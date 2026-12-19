import { describe, it, expect } from 'vitest';
import Papa from 'papaparse';
import { MemoryStorage } from '../storage/memory';
import {
	isShippedFile,
	listTypeTargets,
	rowToDraft,
	saveHomebrewRow,
	upsertHomebrewRow,
	removeHomebrewRow,
	homebrewFile,
	HOMEBREW_SOURCE,
	UPSERT_MODE,
} from './homebrew';
import { makeRow } from './test-utils';
import { parseRow } from './schemas';
import { parseContentDirectives, checkFileMeta } from './meta';

const readRows = async (s: MemoryStorage, file: string) => {
	const { body } = parseContentDirectives(await s.read(file));
	return Papa.parse<Record<string, string>>(body, { header: true, skipEmptyLines: true }).data;
};

describe('homebrew save targets', () => {
	const shipped = ['content/srd-2024', 'content/srd-2014'];

	it('isShippedFile flags files under a shipped root (extensible via the roots list)', () => {
		expect(isShippedFile('content/srd-2024/spells_srd.csv', shipped)).toBe(true);
		expect(isShippedFile('content/homebrew/spells_hb.csv', shipped)).toBe(false);
		expect(isShippedFile('content/mypack/spells.csv', shipped)).toBe(false);
		// a future shipped pack: add its root → flagged automatically
		expect(isShippedFile('content/phb/spells.csv', [...shipped, 'content/phb'])).toBe(true);
	});

	it('lists type files across shipped + homebrew roots, marking shipped ones', async () => {
		const s = new MemoryStorage();
		await s.write('content/srd-2024/spells_srd.csv', 'id\nfireball');
		await s.write('content/homebrew/spells_hb.csv', 'id\nmagic-dart');
		await s.write('content/srd-2024/monsters_srd.csv', 'id\ngoblin'); // other type → excluded
		const t = await listTypeTargets(s, 'spell', shipped);
		expect(t.map((x) => x.file).sort()).toEqual([
			'content/homebrew/spells_hb.csv',
			'content/srd-2024/spells_srd.csv',
		]);
		expect(t.find((x) => x.file.includes('srd'))?.shipped).toBe(true);
		expect(t.find((x) => x.file.includes('homebrew'))?.shipped).toBe(false);
	});
});

describe('the writers refuse a target outside the homebrew root', () => {
	// a re-stamp is irreversible: it restores a hand-edited pack file's `#content-hash` and hands it
	// back to the next seed/update, edits and all
	const shipped = 'content/srd-2014/items_srd.csv';

	it('saveHomebrewRow / upsertHomebrewRow report instead of writing', async () => {
		const s = new MemoryStorage();
		await s.write(shipped, 'id,name_en\nold,Old');
		const add = await saveHomebrewRow(s, 'item', { name_en: 'Axe', systems: '5e' }, shipped);
		const edit = await upsertHomebrewRow(
			s,
			'item',
			{ id: 'old', name_en: 'X' },
			{ file: shipped, mode: UPSERT_MODE.edit },
		);
		expect(add.ok).toBe(false);
		expect(edit.ok).toBe(false);
		expect(await s.read(shipped)).toBe('id,name_en\nold,Old');
	});

	it('removeHomebrewRow throws — a silent no-op would hide the refusal', async () => {
		const s = new MemoryStorage();
		await s.write(shipped, 'id,name_en\nold,Old');
		await expect(removeHomebrewRow(s, 'item', shipped, 'old')).rejects.toThrow();
		expect(await s.read(shipped)).toBe('id,name_en\nold,Old');
	});
});

describe('editor-mode upsert (fork-to-homebrew / edit-in-place)', () => {
	const file = homebrewFile('effect');

	it('rowToDraft flattens a row to cells (systems joined, source dropped, id kept)', () => {
		const row = makeRow('effect', { id: 'dazed', name_en: 'Dazed', text_en: 'x' }, 'SRD 5.1');
		const d = rowToDraft(row);
		expect(d.id).toBe('dazed');
		expect(d.name_en).toBe('Dazed');
		expect(d.source ?? '').toBe(''); // the row's SRD source is NOT carried (upsert forces Homebrew)
	});

	/* audit-dec-18 M6: two saves into one file at once each read the same rows, and one was lost */
	it('two saves into one file at once both land', async () => {
		const s = new MemoryStorage();
		await Promise.all(
			['dazed', 'dizzy'].map((id) =>
				upsertHomebrewRow(
					s,
					'effect',
					{ id, name_en: id, systems: '5e', text_en: id },
					{ file, mode: UPSERT_MODE.edit },
				),
			),
		);
		expect((await readRows(s, file)).map((row) => row.id).sort()).toEqual(['dazed', 'dizzy']);
	});

	it('edits in place — a second upsert REPLACES the same-id row (no duplicate)', async () => {
		const s = new MemoryStorage();
		await upsertHomebrewRow(
			s,
			'effect',
			{ id: 'dazed', name_en: 'Dazed', systems: '5e', text_en: 'v1' },
			{ file, mode: UPSERT_MODE.edit },
		);
		await upsertHomebrewRow(
			s,
			'effect',
			{ id: 'dazed', name_en: 'Dazed', systems: '5e', text_en: 'v2' },
			{ file, mode: UPSERT_MODE.edit },
		);
		const rows = await readRows(s, file);
		expect(rows.length).toBe(1);
		expect(rows[0]?.text_en).toBe('v2');
	});

	it('forks a shipped row into homebrew: same id, source forced to Homebrew', async () => {
		const s = new MemoryStorage();
		const shipped = makeRow(
			'effect',
			{ id: 'blinded', name_en: 'Blinded', text_en: 'orig' },
			'SRD 5.1',
		);
		const draft = rowToDraft(shipped);
		draft.systems = '5e';
		draft.text_en = 'my house rule';
		const res = await upsertHomebrewRow(s, 'effect', draft, { file, mode: UPSERT_MODE.edit });
		expect(res.ok).toBe(true);
		const rows = await readRows(s, file);
		expect(rows[0]?.id).toBe('blinded');
		expect(rows[0]?.source).toBe(HOMEBREW_SOURCE);
		expect(rows[0]?.text_en).toBe('my house rule');
	});

	it('preserves columns beyond the schema (localized prose) instead of dropping them', async () => {
		const s = new MemoryStorage();
		const row = makeRow(
			'effect',
			{ id: 'x', name_en: 'X', text_en: 'e', name_uk: 'Ікс', text_uk: 'опис' },
			'SRD 5.1',
		);
		const draft = rowToDraft(row);
		draft.systems = '5e';
		await upsertHomebrewRow(s, 'effect', draft, { file, mode: UPSERT_MODE.edit });
		const rows = await readRows(s, file);
		expect(rows[0]?.name_uk).toBe('Ікс');
		expect(rows[0]?.text_uk).toBe('опис');
	});

	it('a row with several effects keeps every one through rowToDraft → upsert → parse', async () => {
		const s = new MemoryStorage();
		const row = makeRow(
			'effect',
			{ id: 'blessed', name_en: 'Blessed', effects: ['adv:attack', 'speed:+10'] },
			'SRD 5.1',
		);
		const draft = rowToDraft(row);
		draft.systems = '5e';
		await upsertHomebrewRow(s, 'effect', draft, { file, mode: UPSERT_MODE.edit });
		const reloaded = parseRow('effect', (await readRows(s, file))[0] ?? {});
		expect(reloaded.success && reloaded.data.effects).toEqual(['adv:attack', 'speed:+10']);
	});

	it('an edit keeps the file’s own columns that the form never saw', async () => {
		const s = new MemoryStorage();
		await s.write(file, 'id,name_en,systems,my_notes\r\nx,X,5e,KEEP ME');
		await upsertHomebrewRow(
			s,
			'effect',
			{ id: 'x', name_en: 'X2', systems: '5e' },
			{ file, mode: UPSERT_MODE.edit },
		);
		const rows = await readRows(s, file);
		expect(rows[0]?.name_en).toBe('X2');
		expect(rows[0]?.my_notes).toBe('KEEP ME');
	});

	it('removes a row by id (rewriting the file), and deletes the file when its last row goes', async () => {
		const s = new MemoryStorage();
		await upsertHomebrewRow(
			s,
			'effect',
			{ id: 'a', name_en: 'A', systems: '5e' },
			{ file, mode: UPSERT_MODE.edit },
		);
		await upsertHomebrewRow(
			s,
			'effect',
			{ id: 'b', name_en: 'B', systems: '5e' },
			{ file, mode: UPSERT_MODE.edit },
		);
		await removeHomebrewRow(s, 'effect', file, 'a');
		expect((await readRows(s, file)).map((r) => r.id)).toEqual(['b']);
		await removeHomebrewRow(s, 'effect', file, 'b'); // last row → file removed
		expect(await s.exists(file)).toBe(false);
	});

	it('stamps a #content header (source+license) so the metadata-check pop-up never nags', async () => {
		const s = new MemoryStorage();
		await upsertHomebrewRow(
			s,
			'effect',
			{ id: 'x', name_en: 'X', systems: '5e' },
			{ file, mode: UPSERT_MODE.edit },
		);
		const { directives } = parseContentDirectives(await s.read(file));
		expect(directives.get('source')).toBe(HOMEBREW_SOURCE);
		expect(directives.get('license')).toBeTruthy();
		expect(checkFileMeta(file, directives)).toBeNull(); // required human keys present → no modal
	});
});

describe('fresh save (append a new row)', () => {
	const file = homebrewFile('effect');

	it('appends the validated row and returns its id', async () => {
		const s = new MemoryStorage();
		const res = await saveHomebrewRow(s, 'effect', { name_en: 'Dazed', systems: '5e' }, file);
		expect(res).toEqual({ ok: true, id: 'dazed' }); // id auto-slugged from the name
		expect((await readRows(s, file)).map((r) => r.id)).toEqual(['dazed']);
	});

	// regression: a NEW row must keep columns the schema doesn't declare (localized prose), the same as
	// an edited row does — otherwise a fresh homebrew entry with a translation silently loses it.
	it('preserves columns beyond the schema (localized prose) on a fresh save', async () => {
		const s = new MemoryStorage();
		await saveHomebrewRow(
			s,
			'effect',
			{ id: 'x', name_en: 'X', text_en: 'e', name_uk: 'Ікс', text_uk: 'опис', systems: '5e' },
			file,
		);
		const rows = await readRows(s, file);
		expect(rows[0]?.name_uk).toBe('Ікс');
		expect(rows[0]?.text_uk).toBe('опис');
	});
});

describe("a rewrite respects the file's own column order", () => {
	const header = async (s: MemoryStorage, file: string) => {
		const { body } = parseContentDirectives(await s.read(file));
		return Papa.parse<Record<string, string>>(body, { header: true, preview: 1 }).meta.fields ?? [];
	};

	it('keeps a hand-arranged header when a row is added through the UI', async () => {
		const s = new MemoryStorage();
		const file = homebrewFile('item');
		// a person put the mechanics first and the prose last, the way the packs read
		const mine = 'id,category,damage,name_en,text_en';
		await s.write(file, `${mine}\nmy_axe,weapon,1d8 slashing,My Axe,A nice axe.\n`);

		const saved = await saveHomebrewRow(s, 'item', {
			name_en: 'Second Axe',
			category: 'weapon',
			systems: '5e',
		});
		expect(saved.ok).toBe(true);
		// their five columns stay put and in their order; the schema's extras land after them
		expect((await header(s, file)).slice(0, 5)).toEqual(mine.split(','));
	});

	it('uses the schema order for a file it is creating', async () => {
		const s = new MemoryStorage();
		const saved = await saveHomebrewRow(s, 'item', {
			name_en: 'First Axe',
			category: 'weapon',
			systems: '5e',
		});
		expect(saved.ok).toBe(true);
		expect((await header(s, homebrewFile('item')))[0]).toBe('id');
	});
});
