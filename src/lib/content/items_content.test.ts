import { describe, it, expect } from 'vitest';
import { MemoryStorage } from '../storage/memory';
import { loadContent } from './loader';
import { parseToken, splitGuard } from '../effects/token-parser';
import { readPackFile, loadPacks } from '../../test-support/real-content';
import { newCharacter, characterSchema, classRow, inventoryRow } from '../character/schema';
import { deriveSheet } from '../character/derive';
import { settlePlay } from '../play/settle';
import { computeAttacks, rollEffectsFor } from '../combat/helpers';
import { UNARMED_STRIKE_ID } from '../combat/attacks';
import { parseItemTags, ITEM_TAG } from './item-tags';
import { TOOL_ITEM_CATEGORY } from './schemas';

/*
 * Guards the SHIPPED magic-item data (MAGIC-ITEM-EFX authoring): the `effects` tokens we filled must
 * load cleanly, re-hash without drift, and be KNOWN kinds — a typo'd token silently degrades to an
 * inert note, which is exactly the failure this data is meant to fix. Reads the real shipped files.
 *
 * The VALUES are hand-checked against each edition's own SRD text, so they're asserted literally: a
 * converter re-run that wipes the column (the class_features/conditions failure mode) fails here.
 */
/** How many tables a row's prose prints — a Markdown table by its delimiter row, and any HTML table
 *  a homebrew-style row may still carry. */
const tablesIn = (text: string): number =>
	(text.match(/^\| ?---/gm) ?? []).length + (text.match(/<table>/g) ?? []).length;
/** Does a table in the prose hold this word as a whole cell? */
const hasCell = (text: string, word: string): boolean =>
	new RegExp(String.raw`\|\s*${word}\s*\|`, 'i').test(text) ||
	text.toLowerCase().includes(`>${word}<`);

const EDITIONS = [
	['5.5e', 'srd-2024'],
	['5e', 'srd-2014'],
] as const;

async function loadEdition(pack: string) {
	const s = new MemoryStorage();
	await s.write('c/items_srd.csv', readPackFile(pack, 'items_srd.csv'));
	return loadContent(s, ['c']);
}

/*
 * Shipped TOOLS (TOOLS). Both packs carry the rows a tool proficiency can name, and they differ in
 * exactly one way that is the SOURCE's, not ours: 5.2.1 prints an Ability entry per tool, 5.1 says
 * "Tool use is not tied to a single ability" and prints none. Asserted literally, because a
 * converter re-run that stopped reading the Ability column would leave the sheet guessing.
 */
/*
 * Shipped AMMUNITION (N5 §4). The two editions are asymmetric because their SOURCES are: 5.2.1
 * prints the ammunition type on each weapon AND a table of the types, so the two halves can be
 * matched on a tag; 5.1 prints "Ammunition (range 80/320)" and never says which kind, so its rows
 * carry no `ammo:` tag and nothing here pretends otherwise.
 */
describe('shipped ammunition · what a weapon can spend', () => {
	// the MUNDANE kinds: Ammunition +N is ammunition too, and is what these kinds are the base of
	const ammoRows = (g: Awaited<ReturnType<typeof loadEdition>>) =>
		g.list('item').filter((r) => r.data.category === 'ammunition' && !r.data.rarity);

	it('2024: every `ammo:<kind>` a weapon names has a row that carries it', async () => {
		const g = await loadEdition('srd-2024');
		const rows = ammoRows(g);
		expect(rows).toHaveLength(5);
		const carried = new Set(rows.map((r) => parseItemTags(r.data.tags).get('ammo')));
		const named = new Set(
			g
				.list('item')
				.map((r) => parseItemTags(r.data.tags).get('ammo'))
				.filter((k): k is string => k !== undefined && k !== ''),
		);
		expect(named.size).toBeGreaterThan(0);
		for (const kind of named) expect(carried, `no ammunition row for "${kind}"`).toContain(kind);
		// the count a purchase gives, off the source's own table
		const arrows = rows.find((r) => r.id === 'arrows');
		expect(arrows && parseItemTags(arrows.data.tags).get('quantity')).toBe('20');
	});

	it('2014: the four kinds are ammunition rather than gear, and claim no weapon', async () => {
		const g = await loadEdition('srd-2014');
		const rows = ammoRows(g);
		expect(rows.map((r) => r.id).sort()).toEqual([
			'arrows',
			'blowgun_needles',
			'crossbow_bolts',
			'sling_bullets',
		]);
		for (const row of rows)
			expect(parseItemTags(row.data.tags).get('ammo'), row.id).toBeUndefined();
		// …and no 2014 weapon claims one either, because SRD 5.1 never states the type
		for (const row of g.list('item'))
			expect(parseItemTags(row.data.tags).get('ammo'), row.id).toBeUndefined();
	});
});

describe('shipped tools · the rows a proficiency can name', () => {
	const tools = (g: Awaited<ReturnType<typeof loadEdition>>) =>
		g.list('item').filter((r) => r.data.category === TOOL_ITEM_CATEGORY);

	it("2024 ships the SRD's 25 tools and 10 instrument variants with check abilities", async () => {
		const rows = tools(await loadEdition('srd-2024'));
		expect(rows).toHaveLength(35);
		expect(
			rows
				.filter((row) => parseItemTags(row.data.tags).has('musical_instrument'))
				.map((row) => row.id)
				.sort(),
		).toEqual(
			[
				'musical_instrument',
				'bagpipes',
				'drum',
				'dulcimer',
				'flute',
				'horn',
				'lute',
				'lyre',
				'pan_flute',
				'shawm',
				'viol',
			].sort(),
		);
		for (const row of rows)
			expect(parseItemTags(row.data.tags).get(ITEM_TAG.ability), row.id).toMatch(
				/^(str|dex|con|int|wis|cha)$/,
			);
		const byId = (id: string) =>
			parseItemTags(rows.find((r) => r.id === id)?.data.tags).get(ITEM_TAG.ability);
		expect(byId('thieves_tools')).toBe('dex');
		expect(byId('smiths_tools')).toBe('str');
		expect(byId('disguise_kit')).toBe('cha');
		expect(byId('herbalism_kit')).toBe('int');
	});

	it('2014 ships its 36, and states no ability for any of them', async () => {
		const rows = tools(await loadEdition('srd-2014'));
		expect(rows).toHaveLength(36);
		for (const row of rows)
			expect(parseItemTags(row.data.tags).get(ITEM_TAG.ability), row.id).toBeUndefined();
		// the instruments and gaming sets are separate proficiencies in 5.1, so they are separate rows
		expect(rows.map((r) => r.id)).toEqual(
			expect.arrayContaining(['thieves_tools', 'bagpipes', 'dice_set', 'vehicles']),
		);
	});
});

describe('shipped magic items · effects column is engine-valid', () => {
	for (const [edition, path] of EDITIONS) {
		describe(edition, () => {
			it('loads with no errors and no hash drift (the re-stamp is correct)', async () => {
				const g = await loadEdition(path);
				expect(g.issues.filter((i) => i.level === 'error')).toEqual([]);
				expect(g.driftItems).toEqual([]);
			});

			it('every authored token is a KNOWN kind (no typo degrading to an inert note)', async () => {
				const g = await loadEdition(path);
				const withEffects = g.list('item').filter((r) => (r.data.effects ?? []).length > 0);
				expect(withEffects.length).toBeGreaterThan(5);
				for (const row of withEffects)
					for (const raw of row.data.effects ?? []) {
						const kind = parseToken(splitGuard(raw).token).kind;
						expect(kind, `${row.id}: "${raw}"`).not.toBe('unknown');
					}
			});

			it('the protective items carry their +1 AC AND +1 saves (the DEMO-1 gap)', async () => {
				const g = await loadEdition(path);
				for (const id of ['cloak_of_protection', 'ring_of_protection']) {
					const row = g.list('item').find((r) => r.id === id);
					expect(row?.data.effects, id).toEqual(['flat_bonus:ac+1', 'flat_bonus:saves+1']);
				}
			});

			it('an ability-setting item uses a FLOOR set, so a higher score is never dragged down', async () => {
				const g = await loadEdition(path);
				const byId = (id: string) => g.list('item').find((r) => r.id === id)?.data.effects;
				// RAW: "…is 19. It has no effect if your <ability> is already 19 or higher."
				expect(byId('amulet_of_health')).toEqual(['set_override:con:19:floor']);
				expect(byId('headband_of_intellect')).toEqual(['set_override:int:19:floor']);
				expect(byId('gauntlets_of_ogre_power')).toEqual(['set_override:str:19:floor']);
			});

			// A known KIND with a dead TARGET is the other half of the same failure: it parses, then
			// folds onto nothing. That check lives at derive (which owns the consumers), so run every
			// shipped item token through a real sheet and demand no `unknown target` — this is the gate
			// that catches the next authoring typo, whatever item it lands on.
			it('every authored token has a target the derive actually consumes', async () => {
				const g = await loadPacks(path);
				const c = newCharacter('probe', 'Probe', edition);
				c.play.effects = g
					.list('item')
					.filter((r) => (r.data.effects ?? []).length > 0)
					.map((r, i) => ({
						iid: `i${i}`,
						label: String(r.data.name_en),
						effects: r.data.effects ?? [],
						positive: true,
					}));
				const issues = deriveSheet(characterSchema.parse(c), g).deriveIssues;
				expect(issues.filter((i) => /unknown target/.test(i.detail ?? ''))).toEqual([]);
			});

			it("the Robe of the Archmagi's base AC is a GUARDED set, so armour still wins", async () => {
				const g = await loadPacks(path);
				const robe = g.list('item').find((r) => r.id === 'robe_of_the_archmagi')?.data.effects;
				const c = newCharacter('probe', 'Probe', edition);
				c.play.effects = [{ iid: 'r', label: 'Robe', effects: robe ?? [], positive: true }];
				const s = deriveSheet(characterSchema.parse(c), g);
				// unarmoured, DEX 10 (+0) on a fresh character: base AC 15 + DEX. Proves the guard AND
				// the `15+dex_mod` expression resolve — a set_override is not limited to a literal.
				expect(s.ac.value).toBe(15);
			});

			it('the second tranche folds: resistances, unqualified advantage, a floored Speed', async () => {
				const g = await loadEdition(path);
				const byId = (id: string) => g.list('item').find((r) => r.id === id)?.data.effects;
				// the type is NAMED, so it folds; 2014's Armor of Invulnerability says "nonmagical
				// damage", which is not a type the vocabulary can name — it stays a note (see PLAN).
				expect(byId('staff_of_fire')).toEqual(['damage_sensitivity:resist:fire']);
				expect(byId('cloak_of_arachnida')?.[0]).toBe('damage_sensitivity:resist:poison');
				expect(byId('robe_of_eyes')?.[0]).toBe('advantage:skill.perception');
			});

			it('a Climb Speed "equal to your Speed" follows the walking speed, whatever moved it', async () => {
				const g = await loadPacks(path);
				const slippers = g.list('item').find((r) => r.id === 'slippers_of_spider_climbing');
				expect(slippers?.data.effects).toEqual(['set_override:speed.climb:speed:floor']);
				const cloak = g.list('item').find((r) => r.id === 'cloak_of_arachnida')?.data.effects;
				expect(cloak).toContain('set_override:speed.climb:speed:floor');

				const climbWith = (extra: string[]) => {
					const c = newCharacter('probe', 'Probe', edition);
					c.play.effects = [
						{ iid: 's', label: 'Slippers', effects: slippers?.data.effects ?? [], positive: true },
						{ iid: 'x', label: 'Other', effects: extra, positive: true },
					];
					const s = deriveSheet(characterSchema.parse(c), g);
					return { walk: s.speed.value, climb: s.climbSpeed.value };
				};
				const plain = climbWith([]);
				expect(plain.climb).toBe(plain.walk);
				expect(plain.walk).toBeGreaterThan(0);
				// the species' figure would have been wrong here: the effect moves the walking speed
				const faster = climbWith(['flat_bonus:speed+10']);
				expect(faster).toEqual({ walk: plain.walk + 10, climb: plain.walk + 10 });
			});

			it('Bracers of Defense carry the no-armour-no-shield GUARD, not a bare +2 AC', async () => {
				const g = await loadEdition(path);
				const [token] =
					g.list('item').find((r) => r.id === 'bracers_of_defense')?.data.effects ?? [];
				const { guard, token: effect } = splitGuard(token ?? '');
				expect(guard).toBe('not is_wearing_armor and not is_wearing_shield');
				expect(effect).toBe('flat_bonus:ac+2');
			});
		});
	}
});

describe('shipped charged items · the first consumers of the two-axis recharge (RECHARGE-3)', () => {
	// A charged item says its pool in its OWN effects cell — no `charges` column — so it inherits the
	// whole resource subsystem: pips, spend, the chip, and a rest that knows dawn is not a rest.
	const poolOf = async (dir: string, source: string, system: '5e' | '5.5e', id: string) => {
		const graph = await loadPacks(dir);
		const c = newCharacter('vex', 'Vex', system);
		c.build.inventory = [
			inventoryRow({ item: `item:${source}:${id}`, qty: 1, equipped: true, attuned: true }),
		];
		const sheet = deriveSheet(characterSchema.parse(c), graph);
		return sheet.resources.find((r) => r.pool === id);
	};

	it.each([
		['srd-2024', 'SRD 5.2.1', '5.5e'],
		['srd-2014', 'SRD 5.1', '5e'],
	] as const)(
		'%s: a Gem of Seeing carries 3 charges that come back 1d3 at dawn',
		async (d, s, y) => {
			expect(await poolOf(d, s, y, 'gem_of_seeing')).toMatchObject({
				max: 3,
				recharge: { trigger: 'dawn', amount: '1d3' },
			});
		},
	);

	it('an item that regains ALL of them says so as a bare trigger, not as an amount', async () => {
		expect(await poolOf('srd-2024', 'SRD 5.2.1', '5.5e', 'eyes_of_charming')).toMatchObject({
			max: 3,
			recharge: { trigger: 'dawn' },
		});
	});

	it("a pool only exists while the item is carried — it is the ITEM's pool, not the character's", async () => {
		const graph = await loadPacks('srd-2024');
		const bare = deriveSheet(characterSchema.parse(newCharacter('vex', 'Vex', '5.5e')), graph);
		expect(bare.resources.find((r) => r.pool === 'gem_of_seeing')).toBeUndefined();
	});
});

describe('shipped magic items · the third tranche (the +N families)', () => {
	/** One equipped/attuned item on an otherwise plain level-5 fighter (STR 16 → +3, PB +3). */
	const withItem = async (dir: string, source: string, system: '5e' | '5.5e', ids: string[]) => {
		const graph = await loadPacks(dir);
		const c = newCharacter('vax', 'Vax', system);
		c.build.classes = [classRow({ class: `class:${source}:fighter`, level: 5 })];
		c.build.abilities = { str: 16, dex: 10, con: 12, int: 10, wis: 10, cha: 10 };
		c.build.inventory = ids.map((id) =>
			inventoryRow({
				item: `item:${source}:${id}`,
				qty: 1,
				equipped: true,
				attuned: true,
			}),
		);
		const parsed = characterSchema.parse(c);
		const sheet = deriveSheet(parsed, graph);
		return { sheet, attacks: computeAttacks(parsed, sheet, graph) };
	};

	it.each([
		['srd-2024', 'SRD 5.2.1', '5.5e'],
		['srd-2014', 'SRD 5.1', '5e'],
	] as const)(
		'%s: a +2 weapon adds 2 to ITS to-hit and damage, and to no other weapon',
		async (d, src, sys) => {
			const { attacks } = await withItem(d, src, sys, ['sun_blade', 'longsword']);
			const sun = attacks.find((a) => a.name === 'Sun Blade');
			const plain = attacks.find((a) => a.name === 'Longsword');
			// STR +3, PB +3 → a plain longsword is +6; the Sun Blade is +8 and its damage mod is 5, not 3
			expect([plain?.toHit, sun?.toHit]).toEqual([6, 8]);
			expect(sun?.damageParts[0]?.mod).toBe(5);
			expect(plain?.damageParts[0]?.mod).toBe(3);
		},
	);

	it('a Staff of Power pays out on every stat its text names, not only the weapon half', async () => {
		const bare = await withItem('srd-2024', 'SRD 5.2.1', '5.5e', []);
		const staff = await withItem('srd-2024', 'SRD 5.2.1', '5.5e', ['staff_of_power']);
		// "+2 bonus to Armor Class, saving throws, and spell attack rolls" — three targets, one row
		expect([bare.sheet.ac.value, staff.sheet.ac.value]).toEqual([10, 12]);
		// CON +1 and a fighter's CON save proficiency (+3) make 4; the staff makes it 6
		expect([bare.sheet.abilities.con.save.value, staff.sheet.abilities.con.save.value]).toEqual([
			4, 6,
		]);
	});

	it.each([
		['srd-2024', 'SRD 5.2.1', '5.5e' as const],
		['srd-2014', 'SRD 5.1', '5e' as const],
	])(
		'%s: the Belt of Dwarvenkind adds 2 Constitution, to a maximum of 20',
		async (dir, src, sys) => {
			const graph = await loadPacks(dir);
			const conWith = (score: number) => {
				const c = newCharacter('grog', 'Grog', sys);
				c.build.classes = [classRow({ class: `class:${src}:fighter`, level: 1 })];
				c.build.abilities = { str: 10, dex: 10, con: score, int: 10, wis: 10, cha: 10 };
				c.build.inventory = [
					inventoryRow({
						item: `item:${src}:belt_of_dwarvenkind`,
						qty: 1,
						equipped: true,
						attuned: true,
					}),
				];
				return deriveSheet(characterSchema.parse(c), graph).abilities.con.score.value;
			};
			// RAW is an add and THEN a ceiling — which is exactly what `cap` folding last buys
			expect([conWith(14), conWith(19), conWith(20)]).toEqual([16, 20, 20]);
		},
	);

	it.each([
		['srd-2024', 'SRD 5.2.1', '5.5e'],
		['srd-2014', 'SRD 5.1', '5e'],
	] as const)(
		'%s: Bracers of Archery make a longbow proficient and pay their +2 on it alone',
		async (d, src, sys) => {
			const graph = await loadPacks(d);
			const c = newCharacter('vex', 'Vex', sys);
			c.build.classes = [classRow({ class: `class:${src}:wizard`, level: 5 })]; // no martial weapons
			c.build.abilities = { str: 10, dex: 16, con: 12, int: 16, wis: 10, cha: 10 };
			c.build.inventory = [
				inventoryRow({
					item: `item:${src}:bracers_of_archery`,
					qty: 1,
					equipped: true,
					attuned: true,
				}),
				inventoryRow({ item: `item:${src}:longbow`, qty: 1, equipped: true, attuned: false }),
				inventoryRow({ item: `item:${src}:dagger`, qty: 1, equipped: true, attuned: false }),
			];
			const parsed = characterSchema.parse(c);
			const sheet = deriveSheet(parsed, graph);
			const attacks = computeAttacks(parsed, sheet, graph);
			// the grant is what makes a wizard proficient with a longbow at all: DEX +3 + PB +3
			expect(attacks.find((a) => a.name === 'Longbow')?.toHit).toBe(6);
			// and the +2 damage is SCOPED to those two weapons — it folds at the roll, so it is read
			// there rather than off the attack row, and the dagger must not pick it up
			const dmgOf = (name: string) => {
				const at = attacks.find((a) => a.name === name)!;
				return rollEffectsFor(sheet.facts, 'damage', new Set(at.scopes)).flat;
			};
			expect([dmgOf('Longbow'), dmgOf('Dagger')]).toEqual([2, 0]);
		},
	);

	it('every +N weapon in both packs carries BOTH halves of its bonus', async () => {
		for (const dir of ['srd-2024', 'srd-2014']) {
			const graph = await loadPacks(dir);
			for (const row of graph.list('item')) {
				const fx = row.data.effects ?? [];
				const attack = fx.find((t) => t.startsWith('flat_bonus:attack+'));
				if (!attack) continue;
				const n = attack.slice('flat_bonus:attack+'.length);
				expect(fx, `${dir}/${row.id}`).toContain(`flat_bonus:damage+${n}`);
			}
		}
	});
});

describe('shipped magic items · every one of them has its description', () => {
	// ITEM-TEXT-2014: the 2014 extractor dropped every paragraph containing an `<em>`, and in SRD 5.1
	// the description usually shares the paragraph with the italic type line — so 89 magic rows shipped
	// with an empty text and could never be tokenized. This is the guard that a converter re-run keeps
	// them: a count, not a sample, because the failure was silent and wholesale.
	it.each([
		['srd-2024', 'SRD 5.2.1'],
		['srd-2014', 'SRD 5.1'],
	])('%s: no magic item ships with an empty description', async (dir) => {
		const graph = await loadPacks(dir);
		const blank = graph
			.list('item')
			.filter((r) => r.data.rarity && !String(r.data.text_en ?? '').trim())
			.map((r) => r.id);
		expect(blank).toEqual([]);
	});

	it('a charged wand carries the pool its text states, and it comes back at dawn', async () => {
		const graph = await loadPacks('srd-2014');
		const c = newCharacter('vex', 'Vex', '5e');
		c.build.inventory = [
			inventoryRow({
				item: 'item:SRD 5.1:wand_of_fireballs',
				qty: 1,
				equipped: true,
				attuned: true,
			}),
		];
		expect(
			deriveSheet(characterSchema.parse(c), graph).resources.find(
				(r) => r.pool === 'wand_of_fireballs',
			),
		).toMatchObject({ max: 7, recharge: { trigger: 'dawn', amount: '1d6+1' } });
	});

	it("two wands keep two counts, and a count the copies shared is the first copy's", async () => {
		const graph = await loadPacks('srd-2014');
		const wand = () =>
			inventoryRow({
				item: 'item:SRD 5.1:wand_of_fireballs',
				qty: 1,
				equipped: true,
				attuned: true,
			});
		const c = newCharacter('vax', 'Vax', '5e');
		c.build.inventory = [wand(), wand()];
		c.play.resourcesSpent = { wand_of_fireballs: 3 };
		const parsed = characterSchema.parse(c);
		const derive = (character: typeof parsed) => deriveSheet(character, graph);
		const pools = derive(parsed).resources.filter((r) => r.pool === 'wand_of_fireballs');
		expect(pools.map((p) => p.origin)).toEqual(parsed.build.inventory.map((e) => e.iid));
		const settled = settlePlay(parsed, { derive, locale: 'en', graph }).character;
		expect(settled.play.resourcesSpent).toEqual({ [pools[0]?.id ?? '']: 3 });
	});

	it('a pool with no recharge in its text is CONSUMABLE, never a silent dawn', async () => {
		const graph = await loadPacks('srd-2024');
		const row = graph.list('item').find((r) => r.id === 'ring_of_three_wishes');
		expect(row?.data.effects?.[0]).toBe('grant_resource:ring_of_three_wishes:3:consumable');
	});
});

describe('a magic weapon pays out on ITSELF · D9, and the gather keeps it that way', () => {
	/* The `+N` weapons were authored with empty `effects` cells until this cycle, so nothing had ever
	 * exercised the invariant `attacks.ts` states: a weapon's own attack/damage bonus is a fact about
	 * THAT weapon, and riding the global facts made it a fact about the character — the mundane
	 * longsword beside it, the bare fists, and the magic weapon itself a second time at the roll. */
	const fighterWith = (inventory: { item: string; equipped: boolean; attuned: boolean }[]) => {
		const c = newCharacter('f', 'F', '5.5e');
		c.build.classes = [classRow({ class: 'class:SRD 5.2.1:fighter', level: 5 })];
		c.build.inventory = inventory.map((e) => inventoryRow({ ...e, qty: 1 }));
		return characterSchema.parse(c);
	};
	const ref = (id: string) => `item:SRD 5.2.1:${id}`;

	it('a +1 weapon raises its own row and nothing else, wielded or attuned', async () => {
		const graph = await loadPacks('srd-2024');
		const character = fighterWith([
			{ item: ref('dagger_of_venom'), equipped: true, attuned: false },
			{ item: ref('longsword'), equipped: true, attuned: false },
		]);
		const sheet = deriveSheet(character, graph);
		// nothing global: the roll adds `fx.flat` on top of a row that already carries the bonus, so a
		// non-zero here is the same +1 counted twice on the dagger and once on everything else
		expect(rollEffectsFor(sheet.facts, 'attack').flat).toBe(0);
		expect(rollEffectsFor(sheet.facts, 'damage').flat).toBe(0);
		// a fighter 5 with every ability at 10: proficiency +3 and nothing else, so the dagger's own
		// +1 is the ONLY thing that may separate the two rows — and the fists must stay out of it
		const rows = computeAttacks(character, sheet, graph);
		const toHit = (id: string) => rows.find((a) => a.id === id)?.toHit;
		expect(toHit('longsword')).toBe(3);
		expect(toHit('dagger_of_venom')).toBe(4);
		expect(toHit(UNARMED_STRIKE_ID)).toBe(3);
	});

	it('a sheathed but attuned +3 weapon arms nothing', async () => {
		const graph = await loadPacks('srd-2024');
		const character = fighterWith([
			{ item: ref('defender'), equipped: false, attuned: true },
			{ item: ref('longsword'), equipped: true, attuned: false },
		]);
		const sheet = deriveSheet(character, graph);
		expect(rollEffectsFor(sheet.facts, 'attack').flat).toBe(0);
	});

	it('but what the weapon grants its WIELDER still rides globally', async () => {
		const graph = await loadPacks('srd-2024');
		// the Luck Blade is +1 to attack and damage (its own) AND +1 to saving throws (the wielder's)
		const character = fighterWith([{ item: ref('luck_blade'), equipped: true, attuned: true }]);
		const sheet = deriveSheet(character, graph);
		expect(rollEffectsFor(sheet.facts, 'attack').flat).toBe(0);
		expect(sheet.facts.numeric.some((f) => f.target === 'saves' && f.amount === 1)).toBe(true);
	});
});

/*
 * The item whose resistance is a type the one somebody FOUND names. Each SRD prints the options as a
 * table inside the row — a d10 of ten damage types for the ring and the armor, ten dragons naming
 * five types for the scale mail — and `choice_options` lists exactly the types that table prints.
 */
describe('shipped magic items · a resistance the player answers for, in both editions', () => {
	const TEN = 'acid,cold,fire,force,lightning,necrotic,poison,psychic,radiant,thunder';
	const ROWS = [
		['ring_of_resistance', TEN],
		['armor_of_resistance', TEN],
		['dragon_scale_mail', 'acid,cold,fire,lightning,poison'],
	] as const;

	describe.each([
		['srd-2014', 'SRD 5.1', '5e'],
		['srd-2024', 'SRD 5.2.1', '5.5e'],
	] as const)('%s', (pack, source, system) => {
		it.each(ROWS)(
			'%s offers the types its own table prints, and folds the answer',
			async (id, options) => {
				const graph = await loadPacks(pack);
				const row = graph.get(`item:${source}:${id}`);
				expect(row?.type === 'item' && row.data.choice_options).toBe(options);
				// the table the options are read off is in the row, in the reader's sight
				const text = row?.type === 'item' ? String(row.data.text_en) : '';
				expect(tablesIn(text)).toBeGreaterThan(0);
				for (const option of options.split(',')) expect(hasCell(text, option), option).toBe(true);

				const worn = (choice?: string) => {
					const c = newCharacter('w', 'Wearer', system);
					c.build.classes = [classRow({ class: `class:${source}:fighter`, level: 1 })];
					c.build.inventory = [
						inventoryRow({
							item: `item:${source}:${id}`,
							qty: 1,
							equipped: true,
							attuned: true,
							...(choice === undefined ? {} : { choice }),
						}),
					];
					return deriveSheet(characterSchema.parse(c), graph).damageSensitivities.resist;
				};
				expect(worn()).toEqual([]);
				expect(worn('fire')).toEqual(['fire']);
			},
		);
	});

	it('2014 ships the tables SRD 5.1 prints inside its magic items', async () => {
		const graph = await loadPacks('srd-2014');
		const tables = (id: string) => {
			const row = graph.get(`item:SRD 5.1:${id}`);
			return tablesIn(String(row?.type === 'item' ? row.data.text_en : ''));
		};
		const EXPECTED: Record<string, number> = {
			apparatus_of_the_crab: 1,
			armor_of_resistance: 1,
			bag_of_beans: 1,
			bag_of_tricks: 3,
			belt_of_giant_strength: 1,
			candle_of_invocation: 1,
			carpet_of_flying: 1,
			cube_of_force: 2,
			deck_of_illusions: 1,
			deck_of_many_things: 1,
			dragon_scale_mail: 1,
			efreeti_bottle: 1,
			elemental_gem: 1,
			feather_token: 1,
			// the Giant Fly's ability scores, the one stat block SRD 5.1 prints inside an item
			figurine_of_wondrous_power: 1,
			horn_of_valhalla: 1,
			iron_flask: 1,
			manual_of_golems: 1,
			necklace_of_prayer_beads: 1,
			potion_of_giant_strength: 1,
			potion_of_resistance: 1,
			potions_of_healing: 1,
			ring_of_resistance: 1,
			ring_of_shooting_stars: 1,
			robe_of_useful_items: 1,
			sphere_of_annihilation: 1,
			spell_scroll: 1,
			staff_of_power: 1,
			staff_of_the_magi: 1,
			wand_of_wonder: 1,
		};
		expect(Object.fromEntries(Object.keys(EXPECTED).map((id) => [id, tables(id)]))).toEqual(
			EXPECTED,
		);
		// and no item table anywhere else in the pack: 34 in all
		const all = graph
			.list('item', { system: '5e' })
			.reduce((n, row) => n + tablesIn(String(row.data.text_en)), 0);
		expect(all).toBe(Object.values(EXPECTED).reduce((a, b) => a + b, 0));
	});

	/*
	 * SRD 5.1 prints six magic items whose rarity "varies", and each is one entry there: Belt of
	 * Giant Strength, Figurine of Wondrous Power, Ioun Stone, Potion of Giant Strength, Potion of
	 * Healing and Spell Scroll. Their rarity column is blank, because the entry states one per variety.
	 */
	it('2014 ships the six magic items whose rarity varies', async () => {
		const graph = await loadPacks('srd-2014');
		for (const id of [
			'belt_of_giant_strength',
			'figurine_of_wondrous_power',
			'ioun_stone',
			'potion_of_giant_strength',
			'potions_of_healing',
			'spell_scroll',
		]) {
			const row = graph.get(`item:SRD 5.1:${id}`);
			expect(row?.type === 'item' && row.data.text_en, id).toBeTruthy();
			expect(row?.type === 'item' ? row.data.rarity : 'missing', id).toBeUndefined();
		}
		// the Deck of Many Things reads through to its last card
		const deck = graph.get('item:SRD 5.1:deck_of_many_things');
		expect(deck?.type === 'item' && String(deck.data.text_en)).toContain(
			'The Void. This black card',
		);
	});
});
