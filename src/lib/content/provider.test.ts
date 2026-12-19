import { describe, it, expect } from 'vitest';
import { MemoryStorage } from '#lib/storage/memory.ts';
import { forgetUninstalledPacks, seedShippedContent } from './provider';
import { discoverContentRoots } from './disk';
import { emptyPackConfig, orphanedTranslations, packConfig, registerPack } from './packs.svelte';
import { duringPackWrite } from './remote/install';
import { type MetaKey } from './meta';
import { stampWithHash } from './hash';
import { saveTranslation } from './translate';
import { releaseAdoptedText, restampFiles, RESTAMP_FOR } from './restamp';

/** A CSV with a correct `#content-hash` header for its body — an "untouched, app-seeded" file. */
async function stamped(body: string): Promise<string> {
	return stampWithHash(new Map<MetaKey, string>([['source', 'Test']]), body);
}
const ROOTS = ['content/srd-2024'];
const P = 'content/srd-2024/spells_srd.csv';

/** A pack is a FOLDER under `content/` and the roots are found by scanning for those folders — no
 *  index file to keep in sync (docs/internals/content.md ▸ No manifests). These pin the three things that scan must get
 *  right: user-added packs appear, homebrew never does, and the order is deterministic. */
describe('discoverContentRoots (a pack is a folder)', () => {
	async function withPacks(): Promise<MemoryStorage> {
		const st = new MemoryStorage();
		await st.write('content/srd-2024/spells_srd.csv', 'id\nfireball');
		await st.write('content/srd-2014/spells_srd.csv', 'id\nfireball');
		await st.write('content/homebrew/spells_hb.csv', 'id\nmy_spell');
		await st.write('content/.seed-version', '5');
		return st;
	}

	it('finds every pack folder, excludes homebrew, and ignores loose files', async () => {
		expect(await discoverContentRoots(await withPacks())).toEqual([
			'content/srd-2014',
			'content/srd-2024',
		]);
	});

	// deterministic only — no consumer is allowed to read meaning into the order (the fold is
	// order-independent, a character filters to its own edition, the compendium sorts by name)
	it('returns the same order whatever order the folders came back in', async () => {
		const a = await discoverContentRoots(await withPacks());
		const b = await discoverContentRoots(await withPacks());
		expect(a).toEqual(b);
	});

	it('picks up a pack the user installed, with no code change', async () => {
		const st = await withPacks();
		await st.write('content/phb-homebrew/feats_phb.csv', 'id\nalert');
		expect(await discoverContentRoots(st)).toContain('content/phb-homebrew');
	});

	it('returns nothing (instead of throwing) when content/ does not exist yet', async () => {
		expect(await discoverContentRoots(new MemoryStorage())).toEqual([]);
	});

	// The registry is reconciled against this list, so "unreadable" answering "" would read as
	// "the user uninstalled everything" and take pins + repo URLs with it. Absent → empty is fine;
	// present-but-unreadable has to be loud.
	it('a folder that is THERE but unreadable throws — it must not look like "nothing installed"', async () => {
		const st = await withPacks();
		st.list = () => Promise.reject(new Error('EACCES'));
		await expect(discoverContentRoots(st)).rejects.toThrow('EACCES');
	});

	it('never treats a staging folder or a dotfolder as a pack', async () => {
		const st = await withPacks();
		await st.write('content/srd-2024.prev/spells_srd.csv', 'id\nfireball');
		await st.write('content/srd-2024.new/spells_srd.csv', 'id\nfireball');
		await st.write('content/.pack-cache/abc123', 'bytes');
		expect(await discoverContentRoots(st)).toEqual(['content/srd-2014', 'content/srd-2024']);
	});
});

/** The bundled SRD is a PACK LIKE ANY OTHER, which above all means uninstalling it sticks: the seed
 *  fills a fresh data dir and refreshes what is still installed, and never resurrects what the user
 *  deleted. Tested over the Storage seam (two MemoryStorages) — no Tauri, no fetch. */
describe('seedShippedContent (an uninstalled pack stays uninstalled)', () => {
	const BOTH = ['content/srd-2024', 'content/srd-2014'];
	async function bundled() {
		const from = new MemoryStorage();
		await from.write('content/srd-2024/classes_srd.csv', await stamped('id\nwizard'));
		await from.write('content/srd-2014/classes_srd.csv', await stamped('id\nfighter'));
		return from;
	}

	it('a shipped file the user renamed is refreshed where it is, not seeded beside itself (audit-oct-27 D13)', async () => {
		const withId = (body: string) =>
			stampWithHash(
				new Map<MetaKey, string>([
					['source', 'Test'],
					['id', '0190aaaa-0000-7000-8000-000000000001'],
				]),
				body,
			);
		const from = new MemoryStorage();
		await from.write('content/srd-2024/classes_srd.csv', await withId('id\nwizard'));
		const to = new MemoryStorage();
		await to.write('content/srd-2024/my_classes.csv', await withId('id\nOLD'));
		await to.write('content/.seed-version', '1');

		await seedShippedContent(from, to, ['content/srd-2024'], 2);

		expect(await to.exists('content/srd-2024/classes_srd.csv')).toBe(false);
		expect(await to.read('content/srd-2024/my_classes.csv')).toContain('wizard');
	});

	it('a deleted shipped file comes back, and one switched off stays off', async () => {
		const to = new MemoryStorage();
		await to.write('content/srd-2024/notes.txt', 'the pack is still installed');
		const switchedOff = JSON.stringify({ disabledFiles: ['content/srd-2024/classes_srd.csv'] });
		await to.write('collisions.json', switchedOff);
		await to.write('content/.seed-version', '1');

		await seedShippedContent(await bundled(), to, ['content/srd-2024'], 2);

		expect(await to.exists('content/srd-2024/classes_srd.csv')).toBe(true);
		expect(await to.read('collisions.json')).toBe(switchedOff);
	});

	it('a fresh data dir gets every bundled pack', async () => {
		const to = new MemoryStorage();
		await seedShippedContent(await bundled(), to, BOTH, 1);
		expect(await to.exists('content/srd-2024/classes_srd.csv')).toBe(true);
		expect(await to.exists('content/srd-2014/classes_srd.csv')).toBe(true);
	});

	it('an app update refreshes installed packs but does not bring back a deleted one', async () => {
		const to = new MemoryStorage();
		await to.write('content/srd-2024/classes_srd.csv', await stamped('id\nOLD'));
		await to.write('content/.seed-version', '1'); // seeded before; srd-2014 was uninstalled since

		await seedShippedContent(await bundled(), to, BOTH, 2);

		expect(await to.read('content/srd-2024/classes_srd.csv')).toContain('wizard'); // refreshed
		expect(await to.exists('content/srd-2014/classes_srd.csv')).toBe(false); // stays gone
	});

	/* audit-dec-18 PL4: an unreadable marker read as a first run, and a deleted bundled pack came back */
	it('an unreadable seed marker is not a first run: a deleted pack stays gone', async () => {
		const to = new MemoryStorage();
		await to.write('content/srd-2024/classes_srd.csv', await stamped('id\nOLD'));
		await to.write('content/.seed-version', 'garbled');

		await seedShippedContent(await bundled(), to, BOTH, 2);

		expect(await to.read('content/srd-2024/classes_srd.csv')).toContain('wizard');
		expect(await to.exists('content/srd-2014/classes_srd.csv')).toBe(false);
	});

	/* audit-dec-18 PL5: a plugin file edited in place is replaced (`disk.ts` ▸ the plugins/ rule),
	   and the seed now says which */
	it('names the plugin files edited in place that it replaced', async () => {
		const from = await bundled();
		await from.write('content/srd-2024/plugins/house-rules/main.js', 'globalThis.h = {};');
		const to = new MemoryStorage();
		await seedShippedContent(from, to, BOTH, 1);
		await to.write('content/srd-2024/plugins/house-rules/main.js', 'globalThis.h = { mine: 1 };');

		const { replaced } = await seedShippedContent(from, to, BOTH, 2);

		expect(replaced).toEqual(['content/srd-2024/plugins/house-rules/main.js']);
		expect(await to.read('content/srd-2024/plugins/house-rules/main.js')).toBe(
			'globalThis.h = {};',
		);
	});

	/* A pack may carry plugins in `plugins/<ns>/` (PLUGINS §2), and the seed listed ONE level while
	   the pack differ walked the folder in full — so a bundled pack's code was dropped on the way to
	   disk, and the half that compares packs then saw files the half that writes them never wrote. */
	it('carries a bundled pack’s plugins onto disk, not just its CSVs', async () => {
		const from = await bundled();
		await from.write('content/srd-2024/plugins/house-rules/plugin.json', '{"api":1}');
		await from.write('content/srd-2024/plugins/house-rules/main.js', 'globalThis.h = {};');
		const to = new MemoryStorage();

		await seedShippedContent(from, to, BOTH, 1);

		expect(await to.read('content/srd-2024/plugins/house-rules/main.js')).toContain('globalThis');
		expect(await to.exists('content/srd-2024/plugins/house-rules/plugin.json')).toBe(true);
	});
});

/** The registry says what is installed; a folder can leave without telling it (deleting the pack in
 *  a file manager is a supported way to do anything here). */
describe('forgetUninstalledPacks', () => {
	it('drops an entry whose folder is gone, and keeps the ones still on disk', () => {
		Object.assign(packConfig, emptyPackConfig());
		registerPack('srd-2024', 'https://github.com/o/r');
		registerPack('dark-sun', 'https://github.com/someone/dark-sun');

		forgetUninstalledPacks(['content/srd-2024']);

		expect(Object.keys(packConfig.packs)).toEqual(['srd-2024']);
		// the repo's check state goes with the last pack that used it
		expect(packConfig.repos['https://github.com/someone/dark-sun']).toBeUndefined();
	});

	/* …but "the folder is gone" is also what an apply, a rename and a rollback look like while they
	   are running, and the watcher reloads throughout. Acting on that listing deletes the repo URL
	   and the pin of a pack that is merely between two renames — and only a BUNDLED pack re-adopts
	   itself afterwards, so a third-party one loses them for good. */
	it('keeps every entry while a pack write is in flight — mid-move is not uninstalled', async () => {
		Object.assign(packConfig, emptyPackConfig());
		registerPack('dark-sun', 'https://github.com/someone/dark-sun');

		await duringPackWrite(async () => {
			forgetUninstalledPacks([]); // the listing a reload takes mid-swap: no pack folder at all
		});

		expect(packConfig.packs['dark-sun']?.repo).toBe('https://github.com/someone/dark-sun');
	});
});

describe('seedShippedContent (versioned re-seed on update)', () => {
	it('first run: seeds everything + records the version', async () => {
		const from = new MemoryStorage();
		await from.write(P, await stamped('id\nfireball_v1'));
		const to = new MemoryStorage();

		const { preserved } = await seedShippedContent(from, to, ROOTS, 1);

		expect(preserved).toEqual([]);
		expect(await to.read(P)).toContain('fireball_v1');
		expect(await to.read('content/.seed-version')).toBe('1');
	});

	it('UPDATE overwrites an untouched shipped file with the new bundled data', async () => {
		const from = new MemoryStorage();
		await from.write(P, await stamped('id\nfireball_v2')); // new shipped data
		const to = new MemoryStorage();
		await to.write(P, await stamped('id\nfireball_v1')); // old, unedited (hash matches body)
		// no version marker on disk → treated as older than v2

		const { preserved } = await seedShippedContent(from, to, ROOTS, 2);

		expect(preserved).toEqual([]);
		expect(await to.read(P)).toContain('fireball_v2'); // updated
		expect(await to.read(P)).not.toContain('fireball_v1');
		expect(await to.read('content/.seed-version')).toBe('2');
	});

	it('UPDATE preserves a file the user hand-edited (hash drift)', async () => {
		const from = new MemoryStorage();
		await from.write(P, await stamped('id\nfireball_v2'));
		const to = new MemoryStorage();
		// user edited the body but the recorded hash is stale → drift → their edit is kept
		const drifted = (await stamped('id\nfireball_v1')).replace('fireball_v1', 'MY_HOUSE_RULE');
		await to.write(P, drifted);

		const { preserved } = await seedShippedContent(from, to, ROOTS, 2);

		expect(preserved).toEqual([P]);
		expect(await to.read(P)).toContain('MY_HOUSE_RULE'); // user's edit survives
		expect(await to.read(P)).not.toContain('fireball_v2');
	});

	/* audit-oct-27 D1: "Yes, record my changes" re-stamps the file, and a clean hash alone would make
	 * the house rule replaceable again. */
	it('UPDATE keeps a hand-edit the user adopted in the app, through a later translation too', async () => {
		const HEAD = 'id,name_en,name_uk';
		const from = new MemoryStorage();
		await from.write(P, await stamped(`${HEAD}\nfireball,Fireball v2,`));
		const to = new MemoryStorage();
		const drifted = (await stamped(`${HEAD}\nfireball,Fireball,`)).replace('Fireball,', 'House,');
		await to.write(P, drifted);
		expect(await restampFiles(to, [P], {}, RESTAMP_FOR.user)).toEqual([]);
		await saveTranslation(
			to,
			{ root: ROOTS[0] ?? '', file: 'spells_srd.csv', id: 'fireball' },
			'uk',
			{
				name: 'Дім',
			},
		);

		const { preserved } = await seedShippedContent(from, to, ROOTS, 2);

		expect(preserved).toEqual([P]);
		expect(await to.read(P)).toContain('House');
		expect(await to.read(P)).not.toContain('Fireball v2');
	});

	it('UPDATE replaces an adopted file once the user hands it back', async () => {
		const from = new MemoryStorage();
		await from.write(P, await stamped('id\nfireball_v2'));
		const to = new MemoryStorage();
		await to.write(P, (await stamped('id\nfireball_v1')).replace('fireball_v1', 'MINE'));
		await restampFiles(to, [P], {}, RESTAMP_FOR.user);
		await to.write(P, await releaseAdoptedText(await to.read(P)));

		const { preserved } = await seedShippedContent(from, to, ROOTS, 2);

		expect(preserved).toEqual([]);
		expect(await to.read(P)).toContain('fireball_v2');
	});

	/* audit-oct-27 D10: a CSV open in Excel during an app update threw out of the seed and the whole
	 * content load failed until Excel closed. */
	it('UPDATE goes past a file another program holds, and seeds again next launch', async () => {
		const from = new MemoryStorage();
		const other = 'content/srd-2024/items_srd.csv';
		await from.write(P, await stamped('id\nfireball_v2'));
		await from.write(other, await stamped('id\nrope_v2'));
		const to = new MemoryStorage();
		await to.write(P, await stamped('id\nfireball_v1'));
		await to.write(other, await stamped('id\nrope_v1'));
		const write = to.writeBytes.bind(to);
		to.writeBytes = (path, bytes) =>
			path === P ? Promise.reject(new Error('EBUSY: resource busy or locked')) : write(path, bytes);

		const { failed } = await seedShippedContent(from, to, ROOTS, 2);

		expect(failed).toEqual([P]);
		expect(await to.read(other)).toContain('rope_v2');
		expect(await to.exists('content/.seed-version')).toBe(false);
		to.writeBytes = write; // Excel closed
		expect((await seedShippedContent(from, to, ROOTS, 2)).failed).toEqual([]);
		expect(await to.read(P)).toContain('fireball_v2');
	});

	it('already at the current version: does not rewrite anything', async () => {
		const from = new MemoryStorage();
		await from.write(P, await stamped('id\nfireball_v2'));
		const to = new MemoryStorage();
		await to.write(P, await stamped('id\nfireball_v1')); // stale content, but…
		await to.write('content/.seed-version', '2'); // …already marked current

		await seedShippedContent(from, to, ROOTS, 2);

		expect(await to.read(P)).toContain('fireball_v1'); // NOT rewritten
		expect(await to.read(P)).not.toContain('fireball_v2');
	});
});

/** The seed is the writer with no preview and no undo: an app update runs it at launch. */
describe('seedShippedContent (a translated file)', () => {
	const HEAD = 'id,name_en,name_uk';

	it('UPDATE keeps a translation saved through the app, and copies the replaced file aside', async () => {
		const to = new MemoryStorage();
		await to.write(P, await stamped(`${HEAD}\nfireball,Fireball,`));
		await saveTranslation(
			to,
			{ root: ROOTS[0] ?? '', file: 'spells_srd.csv', id: 'fireball' },
			'uk',
			{ name: 'Вогняна куля' },
		);
		const before = await to.read(P);
		const from = new MemoryStorage();
		await from.write(P, await stamped(`${HEAD}\nfireball,Fireball,\nshield,Shield,`));

		const { preserved } = await seedShippedContent(from, to, ROOTS, 2);

		expect(preserved).toEqual([]);
		expect(await to.read(P)).toContain('Вогняна куля');
		expect(await to.read(P)).toContain('shield'); // and the new shipped row arrived
		const [run] = await to.list('content-backups');
		expect(await to.read(`${run?.path}/srd-2024/spells_srd.csv`)).toBe(before);
		expect(orphanedTranslations.count).toBe(0);
	});

	it('UPDATE that drops a translated row leaves the count and the backup folder to be said', async () => {
		const to = new MemoryStorage();
		await to.write(P, await stamped(`${HEAD}\nfireball,Fireball,`));
		await saveTranslation(
			to,
			{ root: ROOTS[0] ?? '', file: 'spells_srd.csv', id: 'fireball' },
			'uk',
			{ name: 'Вогняна куля' },
		);
		const from = new MemoryStorage();
		await from.write(P, await stamped(`${HEAD}\nshield,Shield,`));

		await seedShippedContent(from, to, ROOTS, 2);

		const [run] = await to.list('content-backups');
		expect(orphanedTranslations).toEqual({ count: 1, backupDir: run?.path });
	});
});
