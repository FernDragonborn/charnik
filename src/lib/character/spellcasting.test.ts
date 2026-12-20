import { describe, it, expect, beforeAll } from 'vitest';
import { ISSUE_KEY } from '../effects/token-parser';
import { MemoryStorage } from '../storage/memory';
import { loadContent, type ContentGraph } from '../content/loader';
import { deriveSheet } from './derive';
import { canCastAsRitual, casterForSpell } from './spellcasting';
import { buildSpellGroups } from '../combat/spells';
import { characterSchema, newCharacter, type Character, classRow } from './schema';
import { loadPacks } from '../../test-support/real-content';

/*
 * End-to-end spellcasting derive (data → access → rules → per-class profile). Locks the L1 slot
 * branch (single vs multiclass), L2 (warlock pact separate), and L11 (a DC PER caster class).
 */
const CLASS = 'id,systems,source,name_en,hit_die,saves,caster,spell_ability';
const cls = (id: string, caster: string, ab: string) =>
	`${id},5.5e,SRD 5.2.1,${id},d6,"int,wis",${caster},${ab}`;
const SLOTS =
	'id,systems,source,kind,level,slot_1,slot_2,slot_3,slot_4,slot_5,slot_6,slot_7,slot_8,slot_9';
const slotRow = (kind: string, level: number, ...s: number[]) =>
	`${kind}_${level},5.5e,SRD 5.2.1,${kind},${level},${[...s, 0, 0, 0, 0, 0, 0, 0, 0, 0].slice(0, 9).join(',')}`;
const CAST = 'id,systems,source,class_id,level,cantrips_known,prepared_known';
const castRow = (c: string, lvl: number, cantrips: number | '', prepared: number) =>
	`${c}_${lvl},5.5e,SRD 5.2.1,${c},${lvl},${cantrips},${prepared}`;

let graph: ContentGraph;
beforeAll(async () => {
	const s = new MemoryStorage();
	await s.write(
		'a/classes_srd.csv',
		[
			CLASS,
			cls('wizard', 'full', 'int'),
			cls('cleric', 'full', 'wis'),
			cls('warlock', 'pact', 'cha'),
			cls('bard', 'full', 'cha'), // deliberately ships NO class_casting rows — see the 5.5e test
		].join('\n'),
	);
	await s.write(
		'a/spell_slots_srd.csv',
		[
			SLOTS,
			slotRow('full', 2, 3),
			slotRow('full', 3, 4, 2),
			slotRow('full', 5, 4, 3, 2),
			slotRow('pact', 5, 0, 0, 2), // 2 slots of 3rd level
		].join('\n'),
	);
	await s.write(
		'a/class_casting_srd.csv',
		[
			CAST,
			castRow('wizard', 3, 3, 6),
			castRow('wizard', 5, 4, 9),
			castRow('cleric', 2, 3, 5),
			castRow('warlock', 5, 2, 6),
		].join('\n'),
	);
	graph = await loadContent(s, ['a']);
	expect(graph.issues.filter((i) => i.level === 'error')).toEqual([]);
});

const make = (build: (c: Character) => void): Character => {
	const c = newCharacter('x', 'X', '5.5e');
	c.build.abilities = { str: 10, dex: 10, con: 10, int: 16, wis: 16, cha: 16 };
	build(c);
	return characterSchema.parse(c);
};

describe('deriveSpellcasting', () => {
	it('single caster: own table, one profile, max spell level from slots', () => {
		const wiz = make(
			(c) => (c.build.classes = [classRow({ class: 'class:SRD 5.2.1:wizard', level: 5 })]),
		);
		const sc = deriveSheet(wiz, graph).spellcasting;
		expect(sc.classes).toHaveLength(1);
		expect(sc.classes[0]!.ability).toBe('int');
		expect(sc.classes[0]!.saveDC.value).toBe(14); // 8 + 3(prof L5) + 3(int)
		expect(sc.classes[0]!.maxSpellLevel).toBe(3); // full@5 → [4,3,2]
		expect(sc.classes[0]!.preparedCap).toBe(9); // class_casting wizard_5
		expect(sc.pools.map((p) => p.spellLevel)).toEqual([1, 2, 3]); // shared long-rest pool
	});

	it('fills down a sparse class_casting table: L4 wizard uses the L3 row, not 0 (E5)', () => {
		// the fixture defines wizard rows only at level 3 (prepared 6) and 5 (prepared 9) — no level 4
		const wiz4 = make(
			(c) => (c.build.classes = [classRow({ class: 'class:SRD 5.2.1:wizard', level: 4 })]),
		);
		const sc = deriveSheet(wiz4, graph).spellcasting;
		expect(sc.classes[0]!.preparedCap).toBe(6); // filled down from wizard_3, not a 0/formula gap
	});

	it('multiclass: TWO DCs (L11), shared pool at summed level, per-class learnable max', () => {
		const gish = make((c) => {
			c.build.classes = [
				classRow({ class: 'class:SRD 5.2.1:wizard', level: 3 }),
				classRow({ class: 'class:SRD 5.2.1:cleric', level: 2 }),
			];
		});
		const sc = deriveSheet(gish, graph).spellcasting;
		expect(sc.classes.map((c) => c.ability).sort()).toEqual(['int', 'wis']); // two DCs
		expect(sc.casterLevel).toBe(5); // 3 + 2, summed
		expect(sc.pools.map((p) => p.spellLevel)).toEqual([1, 2, 3]); // full@5, shared
		// but each class only learns up to ITS OWN table's max
		const wiz = sc.classes.find((c) => c.classId === 'wizard')!;
		const cle = sc.classes.find((c) => c.classId === 'cleric')!;
		expect(wiz.maxSpellLevel).toBe(2); // full@3 → [4,2]
		expect(cle.maxSpellLevel).toBe(1); // full@2 → [3]
	});

	it('a 2014 half-caster at level 1 has no Spellcasting yet, alone or in a multiclass', async () => {
		const srd = await loadPacks('srd-2014');
		const at = (...classes: [string, number][]) => {
			const c = newCharacter('x', 'X', '5e');
			c.build.classes = classes.map(([id, level]) =>
				classRow({ class: `class:SRD 5.1:${id}`, level }),
			);
			return deriveSheet(characterSchema.parse(c), srd).spellcasting;
		};
		expect(at(['paladin', 1], ['ranger', 1]).pools).toEqual([]);
		expect(at(['paladin', 1]).classes).toEqual([]);
		// a Wizard 1 / Paladin 1 casts on the Wizard's own table, not a shared level of 1
		expect(at(['wizard', 1], ['paladin', 1]).classes.map((c) => c.classId)).toEqual(['wizard']);
		// and from level 2 on the half-caster joins: 2 + 2 → half + half = caster level 2
		expect(at(['paladin', 2], ['ranger', 2]).casterLevel).toBe(2);
	});

	it('warlock: pact pool is separate (short rest, forced upcast), no shared level', () => {
		const wl = make(
			(c) => (c.build.classes = [classRow({ class: 'class:SRD 5.2.1:warlock', level: 5 })]),
		);
		const sc = deriveSheet(wl, graph).spellcasting;
		expect(sc.casterLevel).toBe(0); // pact excluded from shared level
		expect(sc.classes[0]!.isPact).toBe(true);
		const pact = sc.pools.find((p) => p.forcedUpcast);
		expect(pact).toMatchObject({ spellLevel: 3, max: 2, recharge: 'short' });
	});
});

/*
 * B25: a casting SUBCLASS (Eldritch Knight — a homebrew/PHB drop-in, since the shipped SRD has none)
 * brings casting online off the SUBCLASS row's caster columns, gated by caster_from_level. The base
 * class (Fighter) is caster:none, so before that level there's no casting at all.
 */
describe('deriveSpellcasting: casting subclass (B25)', () => {
	let g: ContentGraph;
	beforeAll(async () => {
		const s = new MemoryStorage();
		await s.write(
			'a/classes_srd.csv',
			[
				CLASS,
				'fighter,5.5e,SRD 5.2.1,fighter,d10,"str,con",none,',
				// a wizard, so the subclass has a real list to draw from
				'wizard,5.5e,SRD 5.2.1,wizard,d6,"int,wis",full,int',
			].join('\n'),
		);
		await s.write(
			'a/subclasses_srd.csv',
			[
				'id,systems,source,name_en,class_id,caster,caster_share,prepare_style,slot_table,spell_ability,caster_from_level,spell_list',
				// Eldritch Knight: a one-third INT caster from Fighter level 3, off the WIZARD list
				'eldritch_knight,5.5e,SRD 5.2.1,Eldritch Knight,fighter,third,third,known,third,int,3,wizard',
			].join('\n'),
		);
		// two spells: one on the wizard list the subclass names, one that must stay out of reach
		await s.write(
			'a/spells_srd.csv',
			[
				'id,systems,source,name_en,level,school,casting_time,range,components,duration,concentration,ritual,classes',
				'shield,5.5e,SRD 5.2.1,Shield,1,abjuration,reaction,self,V S,1 round,false,false,wizard',
				'cure_wounds,5.5e,SRD 5.2.1,Cure Wounds,1,abjuration,action,touch,V S,instant,false,false,cleric',
			].join('\n'),
		);
		await s.write(
			'a/spell_slots_srd.csv',
			// third-caster table: L3 → two 1st-level slots; L7 → three 1st + one 2nd
			[SLOTS, slotRow('third', 3, 2), slotRow('third', 7, 4, 2)].join('\n'),
		);
		await s.write(
			'a/class_casting_srd.csv',
			// class_casting keyed by the SUBCLASS id (the owner of the casting progression)
			[CAST, castRow('eldritch_knight', 3, 2, 3)].join('\n'),
		);
		g = await loadContent(s, ['a']);
		expect(g.issues.filter((i) => i.level === 'error')).toEqual([]);
	});

	const ek = (level: number): Character =>
		make((c) => {
			c.build.classes = [
				classRow({
					class: 'class:SRD 5.2.1:fighter',
					level,
					subclass: 'subclass:SRD 5.2.1:eldritch_knight',
				}),
			];
		});

	it('below caster_from_level: Fighter 2 EK does not cast', () => {
		expect(deriveSheet(ek(2), g).spellcasting.classes).toHaveLength(0);
	});

	it('at caster_from_level: Fighter 3 EK gets slots, an INT DC, and a prepared cap from the subclass', () => {
		const sc = deriveSheet(ek(3), g).spellcasting;
		expect(sc.classes).toHaveLength(1);
		const p = sc.classes[0]!;
		expect(p.ability).toBe('int');
		expect(p.saveDC.value).toBe(13); // 8 + 2(prof L3) + 3(int 16)
		expect(p.maxSpellLevel).toBe(1); // third@3 → [2]
		expect(p.preparedCap).toBe(3); // class_casting eldritch_knight_3
		expect(sc.pools.map((x) => x.spellLevel)).toEqual([1]); // one 1st-level slot tier
		expect(sc.pools[0]!.max).toBe(2);
	});

	it('B25 tail: the EK reaches the WIZARD spell list its subclass row names, not the cleric one', () => {
		const p = deriveSheet(ek(3), g).spellcasting.classes[0]!;
		expect(p.accessSpellIds).toContain('spell:SRD 5.2.1:shield');
		expect(p.accessSpellIds).not.toContain('spell:SRD 5.2.1:cure_wounds');
	});

	it('a plain Fighter 3 (no EK subclass) still does not cast', () => {
		const plain = make(
			(c) => (c.build.classes = [classRow({ class: 'class:SRD 5.2.1:fighter', level: 3 })]),
		);
		expect(deriveSheet(plain, g).spellcasting.classes).toHaveLength(0);
	});
});

/*
 * Systems must never silently mix. 5e states the prepared count as a FORMULA (ability mod + level);
 * 5.5e states no formula at all — its table is the only source. So a 5.5e class with no
 * `class_casting` row is missing DATA, and the engine must SAY so (content health) rather than quietly
 * applying the other edition's math. See docs/internals/compatibility.md.
 */
describe('deriveSpellcasting: a missing 5.5e casting table surfaces, never falls back to 5e math', () => {
	const bard = (level: number) =>
		make((c) => (c.build.classes = [classRow({ class: 'class:SRD 5.2.1:bard', level })]));

	it('caps at 0 instead of the 5e formula (CHA 16 + level 3 would have read 6)', () => {
		const sheet = deriveSheet(bard(3), graph);
		expect(sheet.spellcasting.classes[0]?.preparedCap).toBe(0);
	});

	it('reports it as a derive issue, so the content-health panel shows it', () => {
		const sheet = deriveSheet(bard(3), graph);
		const issue = sheet.deriveIssues.find((i) => i.token.startsWith('class_casting:'));
		expect(issue?.token).toBe('class_casting:bard');
		expect(issue?.detail).toMatch(/class_casting:bard — no prepared\/known count at level 3/);
		// the level and the edition travel as VALUES — the sentence is the catalog's
		expect(issue?.key).toBe(ISSUE_KEY.noPreparedCount);
		expect(issue?.values).toMatchObject({ level: 3, system: '5.5e (2024)' });
	});

	it('a class that DOES declare the table is untouched', () => {
		const wiz = make(
			(c) => (c.build.classes = [classRow({ class: 'class:SRD 5.2.1:wizard', level: 5 })]),
		);
		const sheet = deriveSheet(wiz, graph);
		expect(sheet.spellcasting.classes[0]?.preparedCap).toBe(9);
		expect(sheet.deriveIssues.filter((i) => i.token.startsWith('class_casting:'))).toEqual([]);
	});
});

/*
 * §D — a feat that teaches spells (Magic Initiate) is a caster profile of its own. RAW it names the
 * ability its spells are cast with, which is the whole of what a profile decides; modelled as one,
 * the picker, the caps and the DC attribution all come for free. Repeatable, so two instances are
 * two profiles with two lists.
 */
describe('deriveSpellcasting: a spell-granting feat (§D)', () => {
	let g: ContentGraph;
	beforeAll(async () => {
		const s = new MemoryStorage();
		await s.write(
			'a/classes_srd.csv',
			[
				CLASS,
				'fighter,5.5e,SRD 5.2.1,fighter,d10,"str,con",none,',
				cls('wizard', 'full', 'int'),
				cls('cleric', 'full', 'wis'),
			].join('\n'),
		);
		await s.write(
			'a/spells_srd.csv',
			[
				'id,systems,source,name_en,level,school,casting_time,range,components,duration,concentration,ritual,classes',
				'fire_bolt,5.5e,SRD 5.2.1,Fire Bolt,0,evocation,action,120 feet,V S,instant,false,false,wizard',
				'shield,5.5e,SRD 5.2.1,Shield,1,abjuration,reaction,self,V S,1 round,false,false,wizard',
				'bless,5.5e,SRD 5.2.1,Bless,1,enchantment,action,30 feet,V S M,1 minute,true,false,cleric',
			].join('\n'),
		);
		await s.write(
			'a/feats_srd.csv',
			[
				'id,systems,source,name_en,category,repeatable,spell_choice,spell_choice_lists,spell_choice_ability',
				'magic_initiate,5.5e,SRD 5.2.1,Magic Initiate,origin,true,"0:2,1:1","cleric,wizard","int,wis,cha"',
				'alert,5.5e,SRD 5.2.1,Alert,origin,false,,,',
			].join('\n'),
		);
		await s.write('a/spell_slots_srd.csv', [SLOTS, slotRow('full', 5, 4, 3, 2)].join('\n'));
		await s.write('a/class_casting_srd.csv', [CAST, castRow('wizard', 5, 4, 9)].join('\n'));
		g = await loadContent(s, ['a']);
		expect(g.issues.filter((i) => i.level === 'error')).toEqual([]);
	});

	const MI = 'feat:SRD 5.2.1:magic_initiate';
	const withFeat = (
		classes: Character['build']['classes'],
		...picks: { key: string; list: string; ability: 'int' | 'wis' | 'cha' }[]
	): Character =>
		make((c) => {
			c.build.classes = classes;
			c.build.feats = [MI];
			c.build.featSpells = picks.map((p) => ({ feat: MI, ...p }));
		});

	it('a NON-caster who took it casts: the feat is the whole profile', () => {
		const sc = deriveSheet(
			withFeat([classRow({ class: 'class:SRD 5.2.1:fighter', level: 5 })], {
				key: 'r1:4',
				list: 'wizard',
				ability: 'cha',
			}),
			g,
		).spellcasting;
		expect(sc.classes).toHaveLength(1);
		const p = sc.classes[0]!;
		expect(p.className).toBe('Magic Initiate');
		expect(p.ability).toBe('cha');
		expect(p.saveDC.value).toBe(14); // 8 + 3(prof L5) + 3(cha 16)
		// the counts ARE the caps: two cantrips and one level-1 spell
		expect(p.cantripCap).toBe(2);
		expect(p.preparedCap).toBe(1);
		expect(p.maxSpellLevel).toBe(1);
		expect(p.accessSpellIds).toContain('spell:SRD 5.2.1:fire_bolt');
		expect(p.accessSpellIds).not.toContain('spell:SRD 5.2.1:bless'); // the cleric list was not chosen
		expect(sc.pools).toEqual([]); // a feat grants no slots
	});

	it('the feat never displaces the class as the primary caster', () => {
		const sc = deriveSheet(
			withFeat([classRow({ class: 'class:SRD 5.2.1:wizard', level: 5 })], {
				key: 'r1:4',
				list: 'cleric',
				ability: 'wis',
			}),
			g,
		).spellcasting;
		expect(sc.classes.map((c) => c.classId)).toEqual(['wizard', `${MI}.r1:4`]);
		expect(sc.casterLevel).toBe(5); // the feat adds nothing to it
	});

	it('a spell off the feat list is cast AS the feat, not as the class', () => {
		const sheet = deriveSheet(
			withFeat([classRow({ class: 'class:SRD 5.2.1:wizard', level: 5 })], {
				key: 'r1:4',
				list: 'cleric',
				ability: 'wis',
			}),
			g,
		);
		expect(casterForSpell(sheet, 'spell:SRD 5.2.1:bless')?.ability).toBe('wis');
		expect(casterForSpell(sheet, 'spell:SRD 5.2.1:shield')?.classId).toBe('wizard');
	});

	it('repeatable: two instances are two profiles with their own lists', () => {
		const sc = deriveSheet(
			withFeat(
				[classRow({ class: 'class:SRD 5.2.1:fighter', level: 8 })],
				{ key: 'r1:4', list: 'wizard', ability: 'int' },
				{ key: 'r1:8', list: 'cleric', ability: 'wis' },
			),
			g,
		).spellcasting;
		expect(sc.classes).toHaveLength(2);
		expect(sc.classes.map((c) => c.ability)).toEqual(['int', 'wis']);
		expect(sc.classes[0]!.accessSpellIds).not.toContain('spell:SRD 5.2.1:bless');
		expect(sc.classes[1]!.accessSpellIds).toContain('spell:SRD 5.2.1:bless');
	});

	it('an answer for a feat the character no longer has is residue, not a profile', () => {
		const stale = make((c) => {
			c.build.classes = [classRow({ class: 'class:SRD 5.2.1:fighter', level: 5 })];
			c.build.feats = []; // the feat was taken out; its answer was left behind
			c.build.featSpells = [{ feat: MI, key: 'r1:4', list: 'wizard', ability: 'int' }];
		});
		expect(deriveSheet(stale, g).spellcasting.classes).toEqual([]);
	});

	it('a feat that teaches nothing makes no profile', () => {
		const none = make((c) => {
			c.build.classes = [classRow({ class: 'class:SRD 5.2.1:fighter', level: 5 })];
			c.build.feats = ['feat:SRD 5.2.1:alert'];
			c.build.featSpells = [
				{ feat: 'feat:SRD 5.2.1:alert', key: 'r1:4', list: 'wizard', ability: 'int' },
			];
		});
		expect(deriveSheet(none, g).spellcasting.classes).toEqual([]);
	});
});

/*
 * Ritual casting is a fact about the CLASS a spell is cast as — and about its subclass, which may
 * grant it to a class that has none. Asserted in both editions: the rule is the same shape in each,
 * and the engine must not have learned it from one.
 */
describe.each([
	['5e', 'SRD 5.1'],
	['5.5e', 'SRD 5.2.1'],
] as const)('ritual casting follows the class the spell is cast as (%s)', (system, source) => {
	let g: ContentGraph;
	const row = (cells: string) => cells.replaceAll('SYS', system).replaceAll('SRC', source);
	beforeAll(async () => {
		const store = new MemoryStorage();
		await store.write(
			'a/classes_srd.csv',
			[
				`${CLASS},ritual_source,ritual`,
				row('wizard,SYS,SRC,wizard,d6,"int,wis",full,int,spellbook,'),
				row('cleric,SYS,SRC,cleric,d8,"wis,cha",full,wis,prepared,'),
				row('sorcerer,SYS,SRC,sorcerer,d6,"con,cha",full,cha,,'),
				row('warlock,SYS,SRC,warlock,d8,"wis,cha",pact,cha,,'),
				// a homebrew class written before the column existed: the boolean still means something
				row('skald,SYS,SRC,skald,d8,"dex,cha",full,cha,,true'),
			].join('\n'),
		);
		await store.write(
			'a/subclasses_srd.csv',
			[
				'id,systems,source,name_en,class_id,ritual_source',
				row('tome_keeper,SYS,SRC,Tome Keeper,warlock,spellbook'),
				row('fiend,SYS,SRC,Fiend,warlock,'),
			].join('\n'),
		);
		await store.write(
			'a/spells_srd.csv',
			[
				'id,systems,source,name_en,level,school,casting_time,range,components,duration,concentration,ritual,classes',
				row(
					'omen,SYS,SRC,Omen,1,divination,action,self,V S,instant,false,true,"wizard,cleric,warlock,skald"',
				),
				row('whisper,SYS,SRC,Whisper,1,divination,action,self,V S,instant,false,true,sorcerer'),
				row(
					'spark,SYS,SRC,Spark,1,evocation,action,60 feet,V S,instant,false,false,"wizard,cleric"',
				),
			].join('\n'),
		);
		g = await loadContent(store, ['a']);
		expect(g.issues.filter((i) => i.level === 'error')).toEqual([]);
	});

	const ref = (type: string, id: string) => `${type}:${source}:${id}`;
	/** A character of the given classes holding one spell, prepared or not. */
	const caster = (
		classes: { id: string; subclass?: string }[],
		spell: string,
		prepared: boolean,
	): Character => {
		const c = newCharacter('x', 'X', system);
		c.build.classes = classes.map(({ id, subclass }) =>
			classRow({
				class: ref('class', id),
				level: 3,
				...(subclass ? { subclass: ref('subclass', subclass) } : {}),
			}),
		);
		c.build.spells = [{ spell: ref('spell', spell), prepared, alwaysPrepared: false }];
		return characterSchema.parse(c);
	};
	/** What the play sheet's row says: may it be cast as a ritual right now? */
	const offered = (c: Character): boolean => {
		const sheet = deriveSheet(c, g);
		const rows = buildSpellGroups({ character: c, sheet, graph: g, groupBy: 'level', pinned: {} });
		return rows.flatMap((group) => group.rows).some((r) => r.ritualCast);
	};

	it("shows no slots on a level the character has none of — every level of a pact caster's", () => {
		const c = caster([{ id: 'warlock' }], 'omen', true);
		const groups = buildSpellGroups({
			character: c,
			sheet: deriveSheet(c, g),
			graph: g,
			groupBy: 'level',
			pinned: {},
		});
		expect(groups.find((group) => group.key === '1')?.slots).toBeNull();
	});

	it('a spellbook caster rituals a spell it has not prepared', () => {
		expect(offered(caster([{ id: 'wizard' }], 'omen', false))).toBe(true);
	});

	it('a prepared caster rituals only what it has prepared', () => {
		expect(offered(caster([{ id: 'cleric' }], 'omen', false))).toBe(false);
		expect(offered(caster([{ id: 'cleric' }], 'omen', true))).toBe(true);
	});

	it('a spell that carries no ritual tag is never one, whoever casts it', () => {
		expect(offered(caster([{ id: 'wizard' }], 'spark', true))).toBe(false);
	});

	it("one class's ritual casting does not reach a spell cast as another", () => {
		const c = caster([{ id: 'wizard' }, { id: 'sorcerer' }], 'whisper', true);
		const sheet = deriveSheet(c, g);
		expect(sheet.spellcasting.ritualCasting).toBe(true); // the wizard half has it
		expect(casterForSpell(sheet, ref('spell', 'whisper'))?.classId).toBe('sorcerer');
		expect(offered(c)).toBe(false);
	});

	it('a subclass grants ritual casting to a class that has none', () => {
		expect(offered(caster([{ id: 'warlock' }], 'omen', true))).toBe(false);
		expect(offered(caster([{ id: 'warlock', subclass: 'fiend' }], 'omen', true))).toBe(false);
		expect(offered(caster([{ id: 'warlock', subclass: 'tome_keeper' }], 'omen', false))).toBe(true);
	});

	it('a class still written with the `ritual` boolean reads as prepared', () => {
		const sheet = deriveSheet(caster([{ id: 'skald' }], 'omen', true), g);
		expect(sheet.spellcasting.classes[0]?.ritualSource).toBe('prepared');
		expect(offered(caster([{ id: 'skald' }], 'omen', false))).toBe(false);
	});

	it('the rule itself: no caster, no ritual', () => {
		expect(canCastAsRitual(undefined, { ritual: true, isPrepared: true })).toBe(false);
	});
});
