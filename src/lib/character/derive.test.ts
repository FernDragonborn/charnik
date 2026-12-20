import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { type ContentGraph } from '../content/loader';
import {
	ABILITIES,
	characterSchema,
	newCharacter,
	type Character,
	classRow,
	inventoryRow,
} from './schema';
import { deriveSheet } from './derive';
import { OVER_CAPACITY_SPEED_FT, TABLE_CHOSEN_ABILITY, toolCheck } from './derive-stats';
import { makeTempContentRoot, buildCharacter } from '../../test-support/fixtures';
import { loadPacks } from '../../test-support/real-content';
import { ISSUE_KEY } from '../effects/token-parser';
import { attackNotes, computeAttacks, formatDamageParts, rollEffectsFor } from '../combat/helpers';
import {
	registerPluginEvaluator,
	clearPluginEvaluator,
	clearPluginMemo,
	type PluginEvaluator,
} from '../effects/plugin-registry';

const S = 'SRD 5.2.1';

async function graphOf(): Promise<ContentGraph> {
	return makeTempContentRoot({
		'classes_srd.csv': [
			'id,systems,source,name_en,hit_die,saves,caster,spell_ability,ritual,weapon_profs,armor_profs',
			`wizard,5.5e,${S},Wizard,d6,"int,wis",full,int,true,"dagger,quarterstaff",light`,
			`fighter,5.5e,${S},Fighter,d10,"str,con",none,,false,"simple,martial","light,medium,heavy,shield"`,
		].join('\n'),
		'species_srd.csv': [
			'id,systems,source,name_en,effects,size,speed,creature_type',
			`hardy,5.5e,${S},Hardy,flat_bonus:con+2,medium,30,humanoid`,
		].join('\n'),
		'species_options_srd.csv': [
			'id,systems,source,name_en,effects,species_id,kind,option_label',
			`stoic,5.5e,${S},Stoic,flat_bonus:wis+1,hardy,subrace,Subrace`,
		].join('\n'),
		'items_srd.csv': [
			'id,systems,source,name_en,effects,category,tags,damage',
			`leather_armor,5.5e,${S},Leather Armor,,armor,"armor:light, ac:11",`,
			`plate_armor,5.5e,${S},Plate Armor,,armor,"armor:heavy, ac:18, dex_cap:0, str_min:15, stealth_disadvantage",`,
			`shield,5.5e,${S},Shield,,shield,ac:2,`,
			`dagger,5.5e,${S},Dagger,,weapon,"simple, melee",1d4 piercing`,
			`greataxe,5.5e,${S},Greataxe,,weapon,"martial, melee, two_handed",1d12 slashing`,
			`sunblade,5.5e,${S},Sun Blade,,weapon,"martial, melee",1d6 slashing; 1d4 radiant`,
			`longbow,5.5e,${S},Longbow,,weapon,"martial, ranged, two_handed",1d8 piercing`,
			// a TEMPLATE: "Weapon (Any Melee Weapon)" says only that it is magical — no category, no dice
			`flame_tongue,5.5e,${S},Flame Tongue,flat_bonus:damage+2,weapon,attunement,`,
			// …and its opposite: a real weapon that happens to do no damage
			`net,5.5e,${S},Net,,weapon,"martial, ranged, thrown",`,
			// an ARMOUR template: "Armor (Medium or Heavy)" states no weight class and no AC
			`adamantine_armor,5.5e,${S},Adamantine Armor,,armor,attunement,`,
			// tools: 5.5e states the ability a check uses, 5.1 leaves it to the table — both shapes
			`thieves_tools,5.5e,${S},Thieves' Tools,,tool,ability:dex,`,
			`smiths_tools,5.5e,${S},Smith's Tools,,tool,,`,
		].join('\n'),
		'feats_srd.csv': [
			'id,systems,source,name_en,effects,category',
			`archery,5.5e,${S},Archery,flat_bonus:attack:ranged+2,fighting_style`,
			`great_weapon_fighting,5.5e,${S},Great Weapon Fighting,"min_die:damage:two_handed,melee:3;min_die:damage:versatile,melee:3",fighting_style`,
		].join('\n'),
		'subclasses_srd.csv': [
			'id,systems,source,name_en,effects,class_id',
			`evoker,5.5e,${S},Evoker,flat_bonus:skill.arcana+1,wizard`,
		].join('\n'),
		'class_features_srd.csv': [
			'id,systems,source,name_en,effects,class_id,level,subclass_id',
			`arcane_ward,5.5e,${S},Arcane Ward,grant_resource:arcane_ward:3:long,wizard,2,`,
			`spell_mastery,5.5e,${S},Spell Mastery,flat_bonus:ac+1,wizard,18,`,
			`sculpt_spells,5.5e,${S},Sculpt Spells,flat_bonus:save.dex+1,wizard,2,evoker`,
			`overchannel,5.5e,${S},Overchannel,flat_bonus:ac+3,wizard,14,evoker`,
		].join('\n'),
		// RES-NAME: a pool's display name comes from content. Deliberately NOT what `titleCase(id)` would
		// produce, so a test can tell the two apart. `ki` below is left unnamed to exercise the fallback.
		'resources_srd.csv': ['id,systems,source,name_en', `arcane_ward,5.5e,${S},Ward Charges`].join(
			'\n',
		),
		'effects_srd.csv': [
			'id,systems,source,name_en,effects,negative,duration_rounds',
			`bless,5.5e,${S},Bless,flat_bonus:ac+1,false,10`,
		].join('\n'),
		'conditions_srd.csv': [
			'id,systems,source,name_en,effects,negative',
			`poisoned,5.5e,${S},Poisoned,disadvantage:attack,true`,
			`frightened,5.5e,${S},Frightened,disadvantage:attack,true`,
		].join('\n'),
		'resource_options_srd.csv': [
			'id,systems,source,name_en,resource_id,cost,action,action_type,available',
			`ward_burst,5.5e,${S},Ward Burst,arcane_ward,2,roll:2d6,action,`,
			`ward_mend,5.5e,${S},Ward Mend,arcane_ward,1,heal:1d10+class_level.wizard,bonus_action,`,
			`ward_shield,5.5e,${S},Ward Shield,arcane_ward,x,note:absorb,reaction,`,
			`ward_bad,5.5e,${S},Bad Cost,arcane_ward,spell_level,note:nope,action,`,
			`ward_ready,5.5e,${S},Ward Ready,arcane_ward,1,note:ready,action,is_combat_start`, // gated to combat start
			`ki_flurry,5.5e,${S},Flurry,ki,1,note:two strikes,bonus_action,`, // a resource the wizard lacks
		].join('\n'),
	});
}

function wizard(): Character {
	const c = newCharacter('mordenkainen', 'Mordenkainen', '5.5e');
	c.build.species = `species:${S}:hardy`;
	c.build.classes = [classRow({ class: `class:${S}:wizard`, level: 3 })];
	c.build.abilities = { str: 10, dex: 14, con: 12, int: 16, wis: 10, cha: 10 };
	c.build.inventory = [
		inventoryRow({ item: `item:${S}:leather_armor`, qty: 1, equipped: true, attuned: false }),
	];
	c.play.effects = [
		{ iid: '1', label: 'Shield of Faith', effects: ['flat_bonus:ac+2'], positive: true },
	];
	return characterSchema.parse(c);
}

describe('deriveSheet aggregator', () => {
	let graph: ContentGraph;
	beforeEach(async () => {
		graph = await graphOf();
	});

	it('cascades a species ability-score bonus into the modifier', () => {
		const s = deriveSheet(wizard(), graph);
		expect(s.abilities.con.baseScore).toBe(12);
		expect(s.abilities.con.score.value).toBe(14); // +2 from Hardy
		expect(s.abilities.con.score.trace.map((t) => t.source)).toContain('Hardy'); // A10: traced
		expect(s.abilities.con.mod).toBe(2);
		expect(s.level).toBe(3);
		expect(s.proficiencyBonus).toBe(2);
	});

	it('B15: a filtered-out row (disabled file/source or collision-lost) is treated as missing', () => {
		// baseline: Hardy's +2 CON applies
		expect(deriveSheet(wizard(), graph).abilities.con.score.value).toBe(14);
		// with an isActive predicate that rejects the Hardy row, its effect is gone AND it's flagged
		const filtered = deriveSheet(wizard(), graph, (row) => row.id !== 'hardy');
		expect(filtered.abilities.con.score.value).toBe(12); // species bonus no longer applied
		expect(filtered.missing.some((m) => m.includes('hardy'))).toBe(true); // surfaced, not silent
	});

	it('RES-NAME: a pool is named by content, and falls back to the id when nothing names it', () => {
		const c = wizard();
		c.build.classes = [classRow({ class: `class:${S}:wizard`, level: 2 })]; // Arcane Ward at L2
		const s = deriveSheet(characterSchema.parse(c), graph);
		// the content row wins over the engine's title-cased id — which is the whole point: a pool's
		// name is not derivable from its key (the shipped case is `focus` → "Focus Points")
		expect(s.resources.find((r) => r.id === 'arcane_ward')?.name).toBe('Ward Charges');
		// and an option's cost chip reads the SAME name, rather than formatting the id a second way
		expect(s.resourceOptions.find((o) => o.id === 'ward_burst')?.resourceName).toBe('Ward Charges');
	});

	it('B15: a disabled class_feature row stops contributing (feature loop respects the filter)', () => {
		const c = wizard();
		c.build.classes = [classRow({ class: `class:${S}:wizard`, level: 2 })]; // Arcane Ward at L2
		const parsed = characterSchema.parse(c);
		expect(deriveSheet(parsed, graph).resources.some((r) => r.id === 'arcane_ward')).toBe(true);
		const filtered = deriveSheet(parsed, graph, (row) => row.id !== 'arcane_ward');
		expect(filtered.resources.some((r) => r.id === 'arcane_ward')).toBe(false);
	});

	it.each(['5e', '5.5e'] as const)(
		'LOAD-SPEED (%s): past the carrying capacity the speed is at most 5 ft, said in its trace',
		(system) => {
			const c = newCharacter('porter', 'Porter', system);
			c.build.abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }; // carries 150 lb
			c.ui.coinWeight = true;
			c.play.currency = { gp: 7000 }; // 140 lb: under
			const under = deriveSheet(characterSchema.parse(c), graph);
			expect(under.carriedLb).toBe(140);
			expect(under.speed.value).toBe(30);
			c.play.currency = { gp: 8000 }; // 160 lb: over
			const over = deriveSheet(characterSchema.parse(c), graph);
			expect(over.speed.value).toBe(OVER_CAPACITY_SPEED_FT);
			expect(over.speed.trace.some((t) => t.op === 'cap' && t.source === 'Over capacity')).toBe(
				true,
			);
			// coins that are not weighed are not carried
			c.ui.coinWeight = false;
			expect(deriveSheet(characterSchema.parse(c), graph).speed.value).toBe(30);
		},
	);

	it('B9: wearing armor you lack proficiency with blocks spellcasting + flags an issue', () => {
		const c = wizard(); // wizard declares armor_profs=light
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:plate_armor`, qty: 1, equipped: true, attuned: false }),
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.spellcasting.armorBlock?.source).toBe('Plate Armor');
		expect(s.spellcasting.armorBlock?.category).toBe('heavy');
		expect(s.deriveIssues.some((i) => i.token === 'armor_proficiency')).toBe(true);
	});

	it('B9: armor you ARE proficient with casts fine (no block)', () => {
		// the base wizard wears leather (light) and is proficient with light armor
		expect(deriveSheet(wizard(), graph).spellcasting.armorBlock).toBeUndefined();
	});

	it('PROF-GRANT: grant_proficiency:armor.heavy lifts the block a class column would keep', () => {
		const c = wizard(); // wizard declares armor_profs=light
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:plate_armor`, qty: 1, equipped: true, attuned: false }),
		];
		c.play.effects = [
			{
				iid: 'd',
				label: 'Life Domain',
				effects: ['grant_proficiency:armor.heavy'],
				positive: true,
			},
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.spellcasting.armorBlock).toBeUndefined();
		expect(s.deriveIssues.some((i) => i.token === 'armor_proficiency')).toBe(false);
		// and it is NOT mistaken for a skill on the way past
		expect(Object.keys(s.skills)).not.toContain('armor.heavy');
	});

	it('PROF-GRANT: an equipment target never reaches the skill or save buckets', () => {
		const c = wizard();
		c.play.effects = [
			{
				iid: 'd',
				label: 'Dwarven Combat Training',
				effects: ['grant_proficiency:weapon.warhammer', 'grant_proficiency:armor.shield'],
				positive: true,
			},
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		// an unconsumed target is what B13 reports; a supported one leaves the sheet clean
		expect(s.deriveIssues.filter((i) => i.token.startsWith('grant_proficiency'))).toEqual([]);
	});

	it('PROF-GRANT: grant_proficiency:saves makes every save proficient', () => {
		const c = wizard();
		c.play.effects = [
			{ iid: 'ds', label: 'Diamond Soul', effects: ['grant_proficiency:saves'], positive: true },
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(ABILITIES.every((a) => s.abilities[a].saveProficient)).toBe(true);
	});

	it('PROF-GRANT: an unknown equipment CATEGORY is still caught (armor.plate is not a category)', () => {
		const c = wizard();
		c.play.effects = [
			{ iid: 'x', label: 'Homebrew', effects: ['grant_proficiency:armor.plate'], positive: true },
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.deriveIssues.some((i) => i.token === 'grant_proficiency:armor.plate')).toBe(true);
	});

	it('ITEM-TEMPLATES: a template weapon says it needs a base, and IS that base once told', () => {
		const c = wizard();
		c.build.abilities = { str: 14, dex: 10, con: 12, int: 16, wis: 10, cha: 10 };
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:flame_tongue`, qty: 1, equipped: true, attuned: false }),
		];
		const blank = characterSchema.parse(c);
		const bare = computeAttacks(blank, deriveSheet(blank, graph), graph)[0]!;
		// no dice, no category, no scopes — and it SAYS so rather than looking like a working attack
		expect(attackNotes(bare)).toContain('Base weapon not set');

		// the player says which weapon it is, and the row inherits everything the base states
		c.build.inventory = [
			inventoryRow({
				item: `item:${S}:flame_tongue`,
				qty: 1,
				equipped: true,
				attuned: false,
				base: `item:${S}:greataxe`,
			}),
		];
		const chosen = characterSchema.parse(c);
		const armed = computeAttacks(chosen, deriveSheet(chosen, graph), graph)[0]!;
		expect(attackNotes(armed)).not.toContain('Base weapon not set');
		expect(armed.damageParts[0]?.pool).toEqual({ 12: 1 }); // the greataxe's die, not a bare modifier
		expect(armed.scopes).toContain('two_handed'); // …and its tags, which scoped effects read
		expect(armed.name).toBe('Flame Tongue'); // still the magic item, not renamed to its base
	});

	it('an item that REQUIRES attunement grants nothing while merely equipped', () => {
		const c = wizard();
		// Flame Tongue carries `attunement` and `flat_bonus:damage+2`; a chosen base makes it a real weapon
		const entry = inventoryRow({
			item: `item:${S}:flame_tongue`,
			qty: 1,
			equipped: true,
			attuned: false,
			base: `item:${S}:greataxe`,
		});
		c.build.inventory = [entry];
		const equipped = characterSchema.parse(c);
		const equippedRow = computeAttacks(equipped, deriveSheet(equipped, graph), graph)[0]!;
		// the greataxe's own dice are there (the base is a mundane weapon), the magic +2 is not
		expect(equippedRow.damageParts[0]?.pool).toEqual({ 12: 1 });
		expect(attackNotes(equippedRow)).toContain('Not attuned');

		c.build.inventory = [inventoryRow({ ...entry, attuned: true })];
		const worn = characterSchema.parse(c);
		const attunedRow = computeAttacks(worn, deriveSheet(worn, graph), graph)[0]!;
		expect(attackNotes(attunedRow)).not.toContain('Not attuned');
		expect(attunedRow.damageParts[0]!.mod).toBe(equippedRow.damageParts[0]!.mod + 2);

		// …and an item that needs NO attunement still works on equip alone
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:leather_armor`, qty: 1, equipped: true, attuned: false }),
		];
		expect(deriveSheet(characterSchema.parse(c), graph).ac.value).toBeGreaterThan(10);
	});

	it('ITEM-TEMPLATES: a chosen base gives an ARMOUR template its AC, not only a weapon its dice', () => {
		const c = wizard();
		c.build.inventory = [
			inventoryRow({
				item: `item:${S}:adamantine_armor`,
				qty: 1,
				equipped: true,
				attuned: false,
				base: `item:${S}:plate_armor`,
			}),
		];
		// the template with a base chosen wears exactly as well as the base itself; without the base it
		// states no `ac` at all and the character stands there unarmoured
		const worn = deriveSheet(characterSchema.parse(c), graph).ac.value;
		const plate = {
			...c,
			build: {
				...c.build,
				inventory: [{ item: `item:${S}:plate_armor`, qty: 1, equipped: true, attuned: false }],
			},
		};
		expect(worn).toBe(deriveSheet(characterSchema.parse(plate), graph).ac.value);
		const unchosen = {
			...c,
			build: {
				...c.build,
				inventory: [{ item: `item:${S}:adamantine_armor`, qty: 1, equipped: true, attuned: false }],
			},
		};
		expect(deriveSheet(characterSchema.parse(unchosen), graph).ac.value).toBeLessThan(worn);
	});

	it('ITEM-TEMPLATES: a weapon that does no damage is NOT a template — a net is still a net', () => {
		const c = wizard();
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:net`, qty: 1, equipped: true, attuned: false }),
		];
		const parsed = characterSchema.parse(c);
		const net = computeAttacks(parsed, deriveSheet(parsed, graph), graph)[0]!;
		expect(attackNotes(net)).not.toContain('Base weapon not set');
	});

	it('A7: a weapon outside the class grants omits the proficiency bonus from to-hit', () => {
		const c = wizard(); // weapon_profs="dagger,quarterstaff" — no martial/greataxe
		c.build.abilities = { str: 14, dex: 10, con: 12, int: 16, wis: 10, cha: 10 }; // STR +2
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:dagger`, qty: 1, equipped: true, attuned: false }),
			inventoryRow({ item: `item:${S}:greataxe`, qty: 1, equipped: true, attuned: false }),
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		const atks = computeAttacks(characterSchema.parse(c), s, graph);
		const dagger = atks.find((a) => a.name === 'Dagger')!;
		const greataxe = atks.find((a) => a.name === 'Greataxe')!;
		// prof bonus at L3 = +2. Dagger (proficient): STR+2 + prof+2 = +4. Greataxe (not): STR+2 only.
		expect(dagger.toHit).toBe(4);
		expect(greataxe.toHit).toBe(2);
		expect(attackNotes(greataxe)).toContain('Not proficient');
	});

	it('PROF-GRANT: a granted weapon proficiency puts the bonus back on that weapon only', () => {
		const c = wizard(); // weapon_profs="dagger,quarterstaff" — no martial/greataxe
		c.build.abilities = { str: 14, dex: 10, con: 12, int: 16, wis: 10, cha: 10 }; // STR +2
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:greataxe`, qty: 1, equipped: true, attuned: false }),
			inventoryRow({ item: `item:${S}:sunblade`, qty: 1, equipped: true, attuned: false }),
		];
		c.play.effects = [
			{
				iid: 'g',
				label: 'Training',
				effects: ['grant_proficiency:weapon.greataxe'],
				positive: true,
			},
		];
		const parsed = characterSchema.parse(c);
		const atks = computeAttacks(parsed, deriveSheet(parsed, graph), graph);
		expect(atks.find((a) => a.name === 'Greataxe')!.toHit).toBe(4); // STR +2 + prof +2
		expect(atks.find((a) => a.name === 'Sun Blade')!.toHit).toBe(2); // martial too, still not proficient
	});

	it('§A: Archery (`flat_bonus:attack:ranged+2`) folds into ranged weapons only, not melee', () => {
		const c = newCharacter('robin', 'Robin', '5.5e'); // fighter — proficient with martial weapons
		c.build.classes = [classRow({ class: `class:${S}:fighter`, level: 3 })];
		c.build.abilities = { str: 14, dex: 14, con: 12, int: 10, wis: 10, cha: 10 }; // STR +2, DEX +2
		c.build.feats = [`feat:${S}:archery`];
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:longbow`, qty: 1, equipped: true, attuned: false }),
			inventoryRow({ item: `item:${S}:dagger`, qty: 1, equipped: true, attuned: false }),
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		const atks = computeAttacks(characterSchema.parse(c), s, graph);
		const longbow = atks.find((a) => a.name === 'Longbow')!;
		const dagger = atks.find((a) => a.name === 'Dagger')!;
		// prof +2. Longbow (ranged, DEX+2): 2 + prof 2 + archery 2 = +6, note shows the bonus.
		expect(longbow.toHit).toBe(6);
		expect(attackNotes(longbow)).toContain('+2 attack');
		// dagger is melee → archery does NOT apply: STR+2 + prof 2 = +4, no scoped note.
		expect(dagger.toHit).toBe(4);
		expect(dagger.notes).toBeUndefined();
	});

	it('§B: Great Weapon Fighting floors the damage dice of a two-handed melee weapon only', () => {
		const c = newCharacter('greta', 'Greta', '5.5e'); // fighter — martial weapon proficiency
		c.build.classes = [classRow({ class: `class:${S}:fighter`, level: 3 })];
		c.build.abilities = { str: 16, dex: 14, con: 12, int: 10, wis: 10, cha: 10 };
		c.build.feats = [`feat:${S}:great_weapon_fighting`];
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:greataxe`, qty: 1, equipped: true, attuned: false }), // two-handed melee
			inventoryRow({ item: `item:${S}:longbow`, qty: 1, equipped: true, attuned: false }), // two-handed RANGED
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		const atks = computeAttacks(characterSchema.parse(c), s, graph);
		const greataxe = atks.find((a) => a.name === 'Greataxe')!;
		const longbow = atks.find((a) => a.name === 'Longbow')!;
		// the full chain: computeAttacks tags the weapon → rollEffectsFor gates the min_die on its scopes
		expect(rollEffectsFor(s.facts, 'damage', new Set(greataxe.scopes)).minDie).toBe(3); // 1/2 → 3
		expect(rollEffectsFor(s.facts, 'damage', new Set(longbow.scopes)).minDie).toBeUndefined(); // ranged
	});

	/*
	 * SRD 5.1 ▸ Fighting Style ▸ Great Weapon Fighting: "you can reroll the die and must use the new
	 * roll, even if the new roll is a 1 or a 2" — a REROLL, which 2024's floor of 3 is not.
	 */
	it('2014 Great Weapon Fighting rerolls the 1s and 2s of a two-handed melee weapon only', async () => {
		const g = await loadPacks('srd-2014');
		const c = newCharacter('grog', 'Grog', '5e');
		c.build.classes = [classRow({ class: 'class:SRD 5.1:fighter', level: 1 })];
		c.build.options = { fighter_fighting_style: ['great_weapon_fighting'] };
		c.build.abilities = { str: 16, dex: 14, con: 12, int: 10, wis: 10, cha: 10 };
		c.build.inventory = [
			inventoryRow({ item: 'item:SRD 5.1:greataxe', qty: 1, equipped: true, attuned: false }),
			inventoryRow({ item: 'item:SRD 5.1:longbow', qty: 1, equipped: true, attuned: false }),
		];
		const character = characterSchema.parse(c);
		const s = deriveSheet(character, g);
		const atks = computeAttacks(character, s, g);
		const scopesOf = (name: string) => new Set(atks.find((a) => a.name === name)?.scopes);
		const greataxe = rollEffectsFor(s.facts, 'damage', scopesOf('Greataxe'));
		expect(greataxe.reroll).toBe(2);
		expect(greataxe.minDie).toBeUndefined();
		expect(rollEffectsFor(s.facts, 'damage', scopesOf('Longbow')).reroll).toBeUndefined();
	});

	it('SCOPED-BONUS: a scoped damage bonus reaches the weapons it names and nothing else', () => {
		const c = newCharacter('greta', 'Greta', '5.5e');
		c.build.classes = [classRow({ class: `class:${S}:fighter`, level: 3 })];
		c.build.abilities = { str: 16, dex: 14, con: 12, int: 10, wis: 10, cha: 10 };
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:greataxe`, qty: 1, equipped: true, attuned: false }), // melee
			inventoryRow({ item: `item:${S}:longbow`, qty: 1, equipped: true, attuned: false }), // ranged
		];
		// the two things the qualifier slot could never say: a whole CATEGORY, and ONE weapon
		c.play.effects = [
			{ iid: 'rage', label: 'Rage', effects: ['flat_bonus:damage.melee+2'], positive: true },
			{ iid: 'axe', label: 'Axe Song', effects: ['flat_bonus:damage.greataxe+1'], positive: true },
		];
		const parsed = characterSchema.parse(c);
		const s = deriveSheet(parsed, graph);
		const atks = computeAttacks(parsed, s, graph);
		const greataxe = atks.find((a) => a.name === 'Greataxe')!;
		const longbow = atks.find((a) => a.name === 'Longbow')!;

		// the axe is melee AND is the named weapon → both bonuses; the bow is neither
		expect(rollEffectsFor(s.facts, 'damage', new Set(greataxe.scopes)).flat).toBe(3);
		expect(rollEffectsFor(s.facts, 'damage', new Set(longbow.scopes)).flat).toBe(0);
		// and a roll that names no scope at all — a save, a skill, an unscoped spell — picks up none
		expect(rollEffectsFor(s.facts, 'damage').flat).toBe(0);
	});

	it('BUG-DMG-1: a multi-type weapon yields one damage part per type; the ability mod folds into the primary part only', () => {
		const c = wizard();
		c.build.abilities = { str: 14, dex: 10, con: 12, int: 16, wis: 10, cha: 10 }; // STR +2
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:sunblade`, qty: 1, equipped: true, attuned: false }),
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		const sunblade = computeAttacks(characterSchema.parse(c), s, graph).find(
			(a) => a.name === 'Sun Blade',
		)!;
		// "1d6 slashing; 1d4 radiant": STR+2 lands on the slashing (primary) part; radiant carries none.
		expect(sunblade.damageParts).toEqual([
			{ pool: { 6: 1 }, mod: 2, type: 'slashing' },
			{ pool: { 4: 1 }, mod: 0, type: 'radiant' },
		]);
		expect(formatDamageParts(sunblade.damageParts)).toBe('1d6 +2 slashing + 1d4 radiant');
	});

	it('piece 3: resolves spend-options for a GRANTED resource; int + `x` costs; drops others', () => {
		const c = wizard();
		c.build.classes = [classRow({ class: `class:${S}:wizard`, level: 2 })]; // Arcane Ward at L2 grants `arcane_ward`
		const s = deriveSheet(characterSchema.parse(c), graph);
		const opts = s.resourceOptions;
		// only options for a resource the character HAS (arcane_ward), never the wizard-less `ki`
		expect(opts.map((o) => o.id).sort()).toEqual([
			'ward_burst',
			'ward_mend',
			'ward_ready',
			'ward_shield',
		]);
		expect(opts.find((o) => o.id === 'ward_burst')?.cost).toBe(2);
		expect(opts.find((o) => o.id === 'ward_shield')?.cost).toBe('x'); // variable spend
		expect(opts.find((o) => o.id === 'ward_shield')?.actionType).toBe('reaction');
		// the unsupported (context-dependent) cost is dropped + flagged, not silently kept
		expect(opts.some((o) => o.id === 'ward_bad')).toBe(false);
		expect(s.deriveIssues.some((i) => i.token === 'cost:spell_level')).toBe(true);
	});

	it('an `available` guard (is_combat_start) greys the option out of combat, opens it at initiative', () => {
		const c = wizard();
		c.build.classes = [classRow({ class: `class:${S}:wizard`, level: 2 })]; // grants arcane_ward + its options
		// out of combat → the gated option is present but NOT available (greyed); ungated ones are
		const out = deriveSheet(characterSchema.parse(c), graph);
		expect(out.resourceOptions.find((o) => o.id === 'ward_ready')?.available).toBe(false);
		expect(out.resourceOptions.find((o) => o.id === 'ward_burst')?.available).toBe(true);
		// first combat round → the window opens
		const inCombat = structuredClone(c);
		inCombat.play.inCombat = true;
		inCombat.play.round = 1;
		const s = deriveSheet(characterSchema.parse(inCombat), graph);
		expect(s.resourceOptions.find((o) => o.id === 'ward_ready')?.available).toBe(true);
	});

	it('piece 3: resolves a heal:/roll: action formula at derive (heal:1d10+class_level.X → concrete dice)', () => {
		const c = wizard();
		c.build.classes = [classRow({ class: `class:${S}:wizard`, level: 2 })]; // Arcane Ward at L2 → class_level.wizard = 2
		const s = deriveSheet(characterSchema.parse(c), graph);
		// the L2 value inside the action is resolved once at derive, like a resource max, so the executor
		// just rolls a ready formula (no live-eval at spend time)
		expect(s.resourceOptions.find((o) => o.id === 'ward_mend')?.action).toBe('heal:1d10+2');
	});

	it('hit-dice pools: single class = one pool sized to level', () => {
		const s = deriveSheet(wizard(), graph); // L3 wizard, d6
		expect(s.hitDice).toEqual([{ die: 'd6', max: 3 }]);
	});

	it('hit-dice pools: multiclass pools same die size, keeps different sizes separate, largest first', () => {
		const c = wizard();
		c.build.classes = [
			classRow({ class: `class:${S}:wizard`, level: 3 }), // d6
			classRow({ class: `class:${S}:fighter`, level: 5 }), // d10
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.hitDice).toEqual([
			{ die: 'd10', max: 5 }, // largest die first (deterministic recover order)
			{ die: 'd6', max: 3 },
		]);
	});

	it('piece 3: no options when the character lacks the resource (autoCalc-empty is safe)', () => {
		expect(deriveSheet(wizard(), graph).resourceOptions.every((o) => o.resourceId !== 'ki')).toBe(
			true,
		);
	});

	it('B17: a play effect with a catalog ref resolves LIVE (fix propagates), stale bake ignored', () => {
		const c = wizard();
		// baked tokens say +5, but the LIVE catalog row (Bless) says +1 → the live value must win
		c.play.effects = [
			{
				iid: 'b',
				label: 'Bless (stale label)',
				effects: ['flat_bonus:ac+5'],
				positive: true,
				source: `effect:${S}:bless`,
			},
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.ac.trace.some((t) => t.note === 'flat_bonus:ac+1')).toBe(true);
		expect(s.ac.trace.some((t) => t.note === 'flat_bonus:ac+5')).toBe(false);
	});

	it('B17: an orphaned ref falls back to the baked tokens AND is flagged missing', () => {
		const c = wizard();
		c.play.effects = [
			{
				iid: 'o',
				label: 'Old Buff',
				effects: ['flat_bonus:ac+2'],
				positive: true,
				source: `effect:${S}:ghost`, // no such row
			},
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.ac.trace.some((t) => t.note === 'flat_bonus:ac+2')).toBe(true); // baked fallback applied
		expect(s.missing.some((m) => m.includes('ghost'))).toBe(true); // orphan surfaced
	});

	it('derives saves with class proficiencies', () => {
		const s = deriveSheet(wizard(), graph);
		expect(s.abilities.int.save.value).toBe(5); // +3 INT + 2 prof (wizard proficient)
		expect(s.abilities.str.save.value).toBe(0); // not proficient
	});

	it('multiclass save proficiencies come from the STARTING class only (A8)', () => {
		const c = wizard();
		c.build.saves = []; // no builder-written saves → derive falls back to the first class
		// Fighter 1 (starting) / Wizard 3 — RAW grants Fighter saves only (STR, CON), NOT Wizard's
		c.build.classes = [
			classRow({ class: `class:${S}:fighter`, level: 1 }),
			classRow({ class: `class:${S}:wizard`, level: 3 }),
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		// level 4 → prof +2. STR 10(+0), CON 14(+2 w/ Hardy), INT 16(+3), WIS 10(+0)
		expect(s.abilities.str.save.value).toBe(2); // Fighter proficient: 0 + 2
		expect(s.abilities.con.save.value).toBe(4); // Fighter proficient: +2 + 2
		expect(s.abilities.int.save.value).toBe(3); // NOT proficient (Wizard is 2nd) — was 5 with the bug
		expect(s.abilities.wis.save.value).toBe(0); // NOT proficient
	});

	it('computes AC from equipped armor + a runtime effect, with provenance', () => {
		const s = deriveSheet(wizard(), graph);
		// leather 11 + DEX 2 + Shield of Faith 2 = 15
		expect(s.ac.value).toBe(15);
		expect(s.ac.trace.map((c) => c.source)).toContain('Shield of Faith');
	});

	it('sums max HP per class (SRD fixed) using the effective CON', () => {
		const s = deriveSheet(wizard(), graph);
		expect(s.maxHp.value).toBe(20); // d6 L3, CON 14 (+2): 8 + 6 + 6
	});

	it('derives spellcasting DC and attack for a caster', () => {
		const s = deriveSheet(wizard(), graph);
		const c = s.spellcasting.classes[0];
		expect(c?.ability).toBe('int');
		expect(c?.saveDC.value).toBe(13); // 8 + 2 + 3
		expect(c?.attack.value).toBe(5); // 2 + 3
	});

	it('E7/A17: ritual casting derives from class.ritual (Wizard has it)', () => {
		expect(deriveSheet(wizard(), graph).spellcasting.ritualCasting).toBe(true);
	});

	it('carries speed from species and capacity from STR', () => {
		const s = deriveSheet(wizard(), graph);
		expect(s.speed.value).toBe(30);
		expect(s.carryingCapacity.value).toBe(150); // STR 10 × 15
	});

	it('A3: heavy armor over the STR requirement drops speed 10 ft, traced', () => {
		const c = wizard(); // STR 10 < plate STR 15
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:plate_armor`, qty: 1, equipped: true, attuned: false }),
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.speed.value).toBe(20); // 30 − 10
		expect(s.speed.trace.some((t) => t.amount === -10 && /STR 15/.test(t.source))).toBe(true);
	});

	it('a movement mode may be stated as the walking speed, and a literal one still stands', () => {
		const c = wizard(); // STR 10 < plate STR 15 → walks 20
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:plate_armor`, qty: 1, equipped: true, attuned: false }),
		];
		c.play.effects = [
			{
				iid: '1',
				label: 'Gloves',
				effects: ['set_override:speed.climb:speed:floor', 'set_override:speed.swim:speed:floor'],
				positive: true,
			},
			{ iid: '2', label: 'Ring', effects: ['set_override:speed.swim:40'], positive: true },
			{ iid: '3', label: 'Half', effects: ['set_override:speed.fly:speed/2'], positive: true },
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.speed.value).toBe(20);
		expect(s.climbSpeed.value).toBe(20);
		expect(s.swimSpeed.value).toBe(40); // the ring's literal 40 beats a floor of 20
		expect(s.flySpeed.value).toBe(10);
		expect(s.deriveIssues.map((i) => i.key)).not.toContain(ISSUE_KEY.misplacedWalkingSpeed);
	});

	it('`speed` read anywhere but a movement mode is refused rather than read as 0', () => {
		const c = wizard();
		c.play.effects = [];
		const before = deriveSheet(characterSchema.parse(c), graph).ac.value;
		c.play.effects = [
			{
				iid: '1',
				label: 'Misplaced',
				effects: ['flat_bonus:ac+speed/10', 'speed >= 30 ? flat_bonus:ac+1'],
				positive: true,
			},
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.ac.value).toBe(before);
		const refused = s.deriveIssues.filter((i) => i.key === ISSUE_KEY.misplacedWalkingSpeed);
		expect(refused).toHaveLength(2);

		// a SET is the case that matters: left as a token it would set AC to the 0 it reads
		c.play.effects = [
			{ iid: '1', label: 'Misplaced', effects: ['set_override:ac:speed'], positive: true },
		];
		expect(deriveSheet(characterSchema.parse(c), graph).ac.value).toBe(before);
	});

	it('a number about one attack is refused on the sheet, where there is no attack', () => {
		const c = wizard();
		c.play.effects = [];
		const before = deriveSheet(characterSchema.parse(c), graph).ac.value;
		c.play.effects = [
			{
				iid: '1',
				label: 'Misplaced',
				effects: [
					'grant_value:save_dc.con:8+proficiency_bonus',
					'flat_bonus:ac+attack_mod',
					// a GRANT needs a weapon to be granted to; a re-pricing is the character's to state
					'extra_attack:cleave:free,same',
					'extra_attack:light:modifier',
				],
				positive: true,
			},
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.ac.value).toBe(before);
		expect(s.deriveIssues.filter((i) => i.key === ISSUE_KEY.attackOnly)).toHaveLength(3);
		expect(s.facts.extraAttackRules).toEqual([
			{ property: 'light', words: ['modifier'], source: 'Misplaced' },
		]);
	});

	it('A3: no speed penalty when STR meets the armor requirement', () => {
		const c = wizard();
		c.build.abilities.str = 15; // meets plate STR 15
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:plate_armor`, qty: 1, equipped: true, attuned: false }),
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.speed.value).toBe(30);
	});

	it('A4: stealth-disadvantage armor imposes disadvantage on Stealth (roll + hover note)', () => {
		const c = wizard();
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:plate_armor`, qty: 1, equipped: true, attuned: false }),
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.facts.disadvantage.some((d) => d.target === 'skill.stealth')).toBe(true);
		expect(s.skills.stealth.notes?.some((n) => /disadvantage/i.test(n.text))).toBe(true);
	});

	it('B13: a known-kind token with a dead target is surfaced, not silently dropped', () => {
		const c = wizard();
		c.play.effects = [
			{ iid: 'x', label: 'Typo', effects: ['flat_bonus:armorclass+1'], positive: true },
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.ac.value).toBe(13); // leather 11 + DEX 2 — the typo'd bonus did NOT apply
		expect(s.deriveIssues.some((i) => /unknown target "armorclass"/.test(i.detail ?? ''))).toBe(
			true,
		);
	});

	it('PLG-9: a near-miss target typo gets a "did you mean?" suggestion', () => {
		const c = wizard();
		c.play.effects = [{ iid: 'x', label: 'Typo', effects: ['flat_bonus:attak+1'], positive: true }];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(
			s.deriveIssues.some(
				(i) =>
					i.key === ISSUE_KEY.unknownTargetSuggested && JSON.stringify(i.values).includes('attack'),
			),
		).toBe(true);
	});

	it('B13: the action-economy targets (action/bonus/reaction) are recognized, not flagged', () => {
		const c = wizard();
		c.play.effects = [
			{ iid: 'h', label: 'Haste', effects: ['flat_bonus:action+1'], positive: true },
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.deriveIssues.some((i) => /unknown target/.test(i.detail ?? ''))).toBe(false);
	});

	it('passive.<any skill> is valid vocab and applies (not just the three senses)', () => {
		const c = wizard();
		c.play.effects = [
			{ iid: 'o', label: 'Keen', effects: ['flat_bonus:passive.athletics+5'], positive: true },
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		// STR 10 (+0), not proficient: passive athletics = 10 + 5 = 15; no false "unknown target"
		expect(s.passives.athletics.value).toBe(15);
		expect(s.deriveIssues.some((i) => /unknown target/.test(i.detail ?? ''))).toBe(false);
	});

	it('A16: apply_condition to a nonexistent condition surfaces an issue', () => {
		const c = wizard();
		c.play.effects = [
			{ iid: 'p', label: 'Poison', effects: ['apply_condition:poisoned'], positive: false },
			{ iid: 'z', label: 'Typo', effects: ['apply_condition:frightend'], positive: false },
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		// the real, edition-matched condition is fine; only the typo'd id is flagged + suggested (PLG-9)
		expect(
			s.deriveIssues.some(
				(i) =>
					i.key === ISSUE_KEY.unknownConditionSuggested &&
					JSON.stringify(i.values).includes('frightened') &&
					/unknown condition "frightend"/.test(i.detail ?? ''),
			),
		).toBe(true);
		expect(s.deriveIssues.some((i) => /unknown condition "poisoned"/.test(i.detail ?? ''))).toBe(
			false,
		);
	});

	it('adds the shield that is EQUIPPED, at the AC its own row declares', () => {
		const c = wizard();
		c.build.inventory = [
			...c.build.inventory,
			inventoryRow({ item: `item:${S}:shield`, qty: 1, equipped: true, attuned: false }),
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.ac.value).toBe(17); // leather 11 + DEX 2 + shield 2 + faith 2
		expect(s.ac.trace.map((x) => x.source)).toContain('Shield');
	});

	it('a shield that is carried but not equipped is worth nothing', () => {
		const c = wizard();
		c.build.inventory = [
			...c.build.inventory,
			inventoryRow({ item: `item:${S}:shield`, qty: 1, equipped: false, attuned: false }),
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.ac.value).toBe(15); // leather 11 + DEX 2 + faith 2
		expect(s.ac.trace.map((x) => x.source)).not.toContain('Shield');
	});

	it('applies a custom flat_bonus to a specific skill and save (GM modifier)', () => {
		const c = wizard();
		c.play.effects = [
			{ iid: 'm1', label: '+2 Stealth', effects: ['flat_bonus:skill.stealth+2'], positive: true },
			{ iid: 'm2', label: '+1 DEX save', effects: ['flat_bonus:save.dex+1'], positive: true },
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		// DEX 14 (+2): stealth = +2 mod + 2 custom = 4; dex save = +2 mod + 1 custom = 3
		expect(s.skills.stealth.value).toBe(4);
		expect(s.abilities.dex.save.value).toBe(3);
	});

	it('cascades a species-option (subrace) ability bonus on top of the species', () => {
		const c = wizard();
		c.build.speciesOption = `species_option:${S}:stoic`;
		const s = deriveSheet(characterSchema.parse(c), graph);
		// CON 12 base +2 (Hardy species) = 14; WIS 10 +1 (Stoic subrace) = 11
		expect(s.abilities.con.score.value).toBe(14);
		expect(s.abilities.wis.score.value).toBe(11);
	});

	it('hp_max effects flow through the seam (Toughness/Aid)', () => {
		const c = wizard();
		c.play.effects = [{ iid: 'a', label: 'Aid', effects: ['flat_bonus:hp_max+5'], positive: true }];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.maxHp.value).toBe(25); // 20 base + 5
		expect(s.maxHp.trace.map((t) => t.source)).toContain('Aid');
	});

	it('advantage on the underlying check moves the passive by +5 (and cancels vs disadvantage)', () => {
		const c = wizard();
		c.play.effects = [
			{ iid: 'a', label: 'Owl', effects: ['advantage:skill.perception'], positive: true },
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.passives.perception.value).toBe(15); // 10 + 0 mod + 5 advantage

		c.play.effects.push({
			iid: 'p',
			label: 'Poisoned',
			effects: ['disadvantage:skills'],
			positive: false,
		});
		const cancelled = deriveSheet(characterSchema.parse(c), graph);
		expect(cancelled.passives.perception.value).toBe(10); // adv + dis cancel
	});

	it('granted expertise is one ladder level (never expertise-without-proficiency)', () => {
		const c = wizard();
		c.play.effects = [
			{
				iid: 'e',
				label: 'Mentor',
				effects: ['grant_proficiency:expertise:skill.stealth'],
				positive: true,
			},
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.skills.stealth.prof).toBe('expertise');
		expect(s.skills.stealth.value).toBe(6); // DEX +2 + prof 2 × 2
	});

	it('grants skill and save proficiency from a grant_proficiency effect', () => {
		const c = wizard();
		c.play.effects = [
			{
				iid: 'g',
				label: 'Skilled',
				effects: ['grant_proficiency:stealth', 'grant_proficiency:save.con'],
				positive: true,
			},
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.skills.stealth.prof).toBe('proficient'); // was 'none'
		expect(s.skills.stealth.value).toBe(4); // DEX +2 + prof +2
		expect(s.abilities.con.save.trace.some((t) => t.layer === 'proficiency')).toBe(true);
	});

	it('TOOLS: a picked tool is listed with the ability its row states', () => {
		const c = wizard();
		c.build.tools = ['thieves_tools'];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.tools).toEqual([{ id: 'thieves_tools', name: "Thieves' Tools", ability: 'dex' }]);
	});

	it('TOOLS: a tool whose edition names no ability says so, rather than guessing one', () => {
		const c = wizard();
		c.build.tools = ['smiths_tools'];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.tools[0]?.ability).toBe(TABLE_CHOSEN_ABILITY);
	});

	it('TOOLS: `grant_proficiency:tool.<id>` grants one, and is neither a skill nor equipment', () => {
		const c = wizard();
		c.play.effects = [
			{
				iid: 't',
				label: 'Guild Artisan',
				effects: ['grant_proficiency:tool.smiths_tools'],
				positive: true,
			},
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.tools.map((t) => t.id)).toEqual(['smiths_tools']);
		// it must not leak into the skill ladder, which is where every non-equipment target used to land
		expect(Object.values(s.skills).every((sk) => sk.prof === 'none')).toBe(true);
		expect(s.deriveIssues.filter((i) => i.token.startsWith('grant_proficiency'))).toEqual([]);
	});

	it('TOOLS: a proficiency the content no longer ships still lists, under its own id', () => {
		const c = wizard();
		c.build.tools = ['dulcimer']; // a 5.1 instrument, not in this 5.5e fixture
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.tools).toEqual([{ id: 'dulcimer', name: 'dulcimer', ability: TABLE_CHOSEN_ABILITY }]);
	});

	it('TOOLS: the check is the ability check plus proficiency, and carries both in its trace', () => {
		const c = wizard();
		c.build.abilities = { str: 10, dex: 14, con: 12, int: 16, wis: 10, cha: 10 }; // DEX +2
		c.build.tools = ['thieves_tools'];
		const s = deriveSheet(characterSchema.parse(c), graph);
		const check = toolCheck(s.abilities.dex.check, s.proficiencyBonus);
		expect(check.value).toBe(4); // DEX +2 + prof +2
		expect(check.trace.filter((t) => t.layer === 'proficiency')).toHaveLength(1);
	});

	it('TOOLS: an `ability_checks` effect reaches a tool check, because it IS an ability check', () => {
		const c = wizard();
		c.build.abilities = { str: 10, dex: 14, con: 12, int: 16, wis: 10, cha: 10 };
		c.build.tools = ['thieves_tools'];
		c.play.effects = [
			{ iid: 'g', label: 'Guidance', effects: ['flat_bonus:ability_checks+2'], positive: true },
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(toolCheck(s.abilities.dex.check, s.proficiencyBonus).value).toBe(6);
	});

	it('§C: build.featSkills (Skilled choice-grant) makes a skill proficient like a class pick', () => {
		const c = wizard();
		c.build.abilities = { str: 10, dex: 14, con: 12, int: 16, wis: 10, cha: 10 }; // DEX +2
		c.build.featSkills = ['stealth']; // chosen via a Skilled-style feat
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.skills.stealth.prof).toBe('proficient');
		expect(s.skills.stealth.value).toBe(4); // DEX +2 + prof +2 (L3)
	});

	it('collects damage defenses from damage_sensitivity effects, one bucket per relation', () => {
		const c = wizard();
		c.play.effects = [
			{
				iid: 'd',
				label: 'Wards',
				effects: [
					'damage_sensitivity:resist:fire',
					'damage_sensitivity:immune:poison',
					'damage_sensitivity:resist:cold',
				],
				positive: true,
			},
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.damageSensitivities.resist).toEqual(['fire', 'cold']);
		expect(s.damageSensitivities.immune).toEqual(['poison']);
		expect(s.damageSensitivities.vulnerable).toEqual([]);
	});

	it('a sense is a range, and two sources of one take the greater', () => {
		const c = wizard();
		c.play.effects = [
			{
				iid: 's',
				label: 'Sources',
				effects: [
					'set_override:senses.darkvision:60:floor',
					'set_override:senses.darkvision:120:floor',
					'set_override:senses.truesight:30:floor',
				],
				positive: true,
			},
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.senses.darkvision?.value).toBe(120);
		expect(s.senses.truesight?.value).toBe(30);
		// no list of senses exists anywhere: a sense nothing grants is ABSENT, not present at zero
		expect(s.senses.blindsight).toBeUndefined();
	});

	/* `??=` on a plain object found the prototype's `constructor` and kept it */
	it('a homebrew sense named like an object method is a sense like any other', () => {
		const c = wizard();
		c.play.effects = [
			{
				iid: 's',
				label: 'Odd senses',
				// targets are lower-cased on the way in, so `constructor` is the one such name a token reaches
				effects: ['set_override:senses.constructor:40:floor'],
				positive: true,
			},
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.senses['constructor']?.value).toBe(40);
	});

	it('a sense name is open vocabulary, so a pack may invent one', () => {
		const c = wizard();
		c.play.effects = [
			{
				iid: 'p',
				label: 'Pack',
				effects: ['set_override:senses.echolocation:40:floor'],
				positive: true,
			},
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.senses.echolocation?.value).toBe(40);
		expect(s.facts.unknown).toEqual([]); // and it is not reported as a target nothing consumes
	});

	it('collects condition immunities, deduped, and keeps a word no condition row carries', () => {
		const c = wizard();
		c.play.effects = [
			{
				iid: 'i',
				label: 'Oaths',
				// `disease` is deliberately not a condition anywhere in the SRD: 2014 states the
				// immunity in those words, so the target namespace has to take a word with no row.
				effects: [
					'condition_immunity:charmed',
					'condition_immunity:disease',
					'condition_immunity:charmed',
				],
				positive: true,
			},
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.conditionImmunities).toEqual(['charmed', 'disease']);
	});

	it('a guarded immunity is only true while its guard is', () => {
		const c = wizard();
		c.play.effects = [
			{
				iid: 'm',
				label: 'Mindless Rage',
				effects: ['is_raging ? condition_immunity:charmed'],
				positive: true,
			},
		];
		expect(deriveSheet(characterSchema.parse(c), graph).conditionImmunities).toEqual([]);
		c.play.effects = [
			...c.play.effects,
			{ iid: 'r', label: 'Rage', effects: ['apply_condition:rage'], positive: true },
		];
		expect(deriveSheet(characterSchema.parse(c), graph).conditionImmunities).toEqual(['charmed']);
	});

	it('collects trackable resources from grant_resource effects', () => {
		const c = wizard();
		c.play.effects = [
			{
				iid: 'r',
				label: 'Class features',
				effects: ['grant_resource:rage:3:long', 'grant_resource:ki:5:short'],
				positive: true,
			},
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		const byId = Object.fromEntries(s.resources.map((r) => [r.id, r]));
		expect(byId.rage).toMatchObject({
			name: 'Rage',
			max: 3,
			recharge: { trigger: 'long', amount: 'all' },
		});
		expect(byId.ki).toMatchObject({
			name: 'Ki',
			max: 5,
			recharge: { trigger: 'short', amount: 'all' },
		});
	});

	it('auto-calc off drops the effect layers (base values only)', () => {
		const c = wizard();
		c.play.autoCalc = false;
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.ac.value).toBe(13); // leather 11 + DEX 2, no Shield of Faith
		expect(s.ac.trace.map((x) => x.source)).not.toContain('Shield of Faith');
	});

	it('gathers class-feature effects up to the class level (and not above it)', () => {
		const s = deriveSheet(wizard(), graph); // wizard 3
		// Arcane Ward (L2) applies → its resource pool exists
		expect(s.resources.map((r) => r.id)).toContain('arcane_ward');
		// Spell Mastery (L18) must NOT apply at level 3
		expect(s.ac.trace.map((t) => t.source)).not.toContain('Spell Mastery');
	});

	it('applies subclass features only when that subclass is chosen', () => {
		const plain = deriveSheet(wizard(), graph);
		// no subclass chosen → Sculpt Spells (evoker L2) must not touch the DEX save
		expect(plain.abilities.dex.save.trace.map((t) => t.source)).not.toContain('Sculpt Spells');

		const c = wizard();
		c.build.classes = [
			classRow({ class: `class:${S}:wizard`, level: 3, subclass: `subclass:${S}:evoker` }),
		];
		const s = deriveSheet(characterSchema.parse(c), graph);
		// the subclass row's own tokens + its L2 feature apply; its L14 feature does not
		expect(s.skills.arcana.trace.map((t) => t.source)).toContain('Evoker');
		expect(s.abilities.dex.save.trace.map((t) => t.source)).toContain('Sculpt Spells');
		expect(s.ac.trace.map((t) => t.source)).not.toContain('Overchannel');
	});

	it('reports a missing content ref instead of crashing', () => {
		const c = wizard();
		c.build.species = `species:${S}:does-not-exist`;
		const s = deriveSheet(characterSchema.parse(c), graph);
		expect(s.missing).toContain(`species:${S}:does-not-exist`);
		// CON bonus is gone (species unresolved), so CON is base 12 → mod +1
		expect(s.abilities.con.mod).toBe(1);
	});
});

describe('deriveSheet · L2 value expressions (EXPR-2)', () => {
	async function exprGraph(): Promise<ContentGraph> {
		const g = await makeTempContentRoot({
			'classes_srd.csv': [
				'id,systems,source,name_en,hit_die,saves',
				`monk,5.5e,${S},Monk,d8,"str,dex"`,
			].join('\n'),
			'species_srd.csv': [
				'id,systems,source,name_en,effects,size,speed,creature_type',
				// AC scales with character level: ceil(level/2); Ki pool = monk level
				`ward,5.5e,${S},Ward,flat_bonus:ac+ceil(level/2),medium,30,humanoid`,
			].join('\n'),
			'class_features_srd.csv': [
				'id,systems,source,name_en,effects,class_id,level,subclass_id',
				`ki,5.5e,${S},Ki,grant_resource:ki:class_level.monk:short,monk,1,`,
			].join('\n'),
		});
		expect(g.issues.filter((i) => i.level === 'error')).toEqual([]);
		return g;
	}

	function monk(level: number): Character {
		return buildCharacter({
			id: 'kwai',
			name: 'Kwai',
			build: {
				species: `species:${S}:ward`,
				classes: [classRow({ class: `class:${S}:monk`, level })],
				abilities: { str: 12, dex: 16, con: 12, int: 10, wis: 14, cha: 10 },
			},
		});
	}

	it('folds a level-scaling AC expression into the sheet', async () => {
		const g = await exprGraph();
		// unarmored AC = 10 + dex(3) = 13; + ceil(level/2)
		expect(deriveSheet(monk(4), g).ac.value).toBe(13 + 2); // ceil(4/2)=2
		expect(deriveSheet(monk(9), g).ac.value).toBe(13 + 5); // ceil(9/2)=5
	});

	it('resolves a computed resource pool (Ki = monk level)', async () => {
		const g = await exprGraph();
		const ki = deriveSheet(monk(6), g).resources.find((r) => r.id === 'ki');
		expect(ki?.max).toBe(6);
	});
});

describe('deriveSheet · L2 condition guards (EXPR-3)', () => {
	async function guardGraph(): Promise<ContentGraph> {
		const g = await makeTempContentRoot({
			'classes_srd.csv': [
				'id,systems,source,name_en,hit_die,saves',
				`barbarian,5.5e,${S},Barbarian,d12,"str,con"`,
			].join('\n'),
			'species_srd.csv': [
				'id,systems,source,name_en,effects,size,speed,creature_type',
				// Unarmored Defense: only applies with no armor; a CON-save bonus while bloodied
				`brute,5.5e,${S},Brute,armor_type==none ? set_override:ac:13; is_bloodied ? flat_bonus:save.con+2,medium,30,humanoid`,
			].join('\n'),
		});
		expect(g.issues.filter((i) => i.level === 'error')).toEqual([]);
		return g;
	}

	function brute(hpCurrent: number, hpMax: number): Character {
		return buildCharacter({
			id: 'grog',
			name: 'Grog',
			build: {
				species: `species:${S}:brute`,
				classes: [classRow({ class: `class:${S}:barbarian`, level: 5 })],
				abilities: { str: 16, dex: 14, con: 16, int: 8, wis: 10, cha: 8 },
			},
			play: {
				hp: { current: hpCurrent, max: hpMax, temp: 0 },
			},
		});
	}

	it('applies an enum-guarded override only when the guard holds', async () => {
		const g = await guardGraph();
		// no armor → Unarmored Defense sets AC to 13 (overrides the 10+dex base)
		const healthy = deriveSheet(brute(50, 50), g);
		expect(healthy.ac.value).toBe(13);
	});

	it('applies a bloodied guard only below half HP', async () => {
		const g = await guardGraph();
		// CON save base = +3 mod + 3 prof (barbarian) = 6; bloodied adds +2
		expect(deriveSheet(brute(50, 50), g).abilities.con.save.value).toBe(6); // healthy: no bonus
		expect(deriveSheet(brute(20, 50), g).abilities.con.save.value).toBe(8); // bloodied (≤25): +2
	});

	it('reports no derive issues on clean guarded content', async () => {
		const g = await guardGraph();
		expect(deriveSheet(brute(50, 50), g).deriveIssues).toEqual([]);
	});

	it('exposes the resolved (guard-stripped) effect list for the roll path (B21)', async () => {
		const g = await guardGraph();
		const tokens = deriveSheet(brute(20, 50), g).resolvedEffects.flatMap((e) => e.tokens);
		expect(tokens).toContain('flat_bonus:save.con+2'); // bloodied guard passed → stripped
		expect(tokens.some((t) => t.includes('?'))).toBe(false); // no raw guards leak through
	});
});

describe('deriveSheet · guard ctx is fail-closed (two-pass resolve)', () => {
	async function condGraph(): Promise<ContentGraph> {
		const g = await makeTempContentRoot({
			'classes_srd.csv': [
				'id,systems,source,name_en,hit_die,saves',
				`barbarian,5.5e,${S},Barbarian,d12,"str,con"`,
			].join('\n'),
			'species_srd.csv': [
				'id,systems,source,name_en,effects,size,speed,creature_type',
				`brute,5.5e,${S},Brute,is_raging ? flat_bonus:ac+2,medium,30,humanoid`,
			].join('\n'),
			'conditions_srd.csv': [
				'id,systems,source,name_en,effects,negative',
				`rage,5.5e,${S},Rage,flat_bonus:save.str+1,false`,
				`marked,5.5e,${S},Marked,flat_bonus:ac+5,true`,
			].join('\n'),
		});
		expect(g.issues.filter((i) => i.level === 'error')).toEqual([]);
		return g;
	}

	function brute(): Character {
		return buildCharacter({
			id: 'grog',
			name: 'Grog',
			build: {
				species: `species:${S}:brute`,
				classes: [classRow({ class: `class:${S}:barbarian`, level: 5 })],
				abilities: { str: 16, dex: 14, con: 16, int: 8, wis: 10, cha: 8 },
			},
			play: {
				hp: { current: 50, max: 50, temp: 0 },
			},
		});
	}

	it('a FALSE-guarded apply_condition does not activate its condition (no fail-open)', async () => {
		const g = await condGraph();
		const c = brute();
		// guard is false at full HP → rage must NOT come active → is_raging stays false
		c.play.effects = [
			{
				iid: 'f',
				label: 'Frenzy',
				effects: ['hp_percent<=25 ? apply_condition:rage'],
				positive: true,
			},
		];
		const s = deriveSheet(c, g);
		expect(s.ac.trace.map((t) => t.source)).not.toContain('Brute'); // is_raging ? +2 AC off
		expect(s.abilities.str.save.trace.map((t) => t.source)).not.toContain('Frenzy → Rage');
	});

	it('a self-fulfilling has_condition guard stays false (cannot bootstrap itself)', async () => {
		const g = await condGraph();
		const c = brute();
		c.play.effects = [
			{
				iid: 's',
				label: 'Loop',
				effects: ['has_condition.marked ? apply_condition:marked'],
				positive: false,
			},
		];
		const s = deriveSheet(c, g);
		expect(s.ac.trace.map((t) => t.source)).not.toContain('Loop → Marked'); // no +5 AC
	});

	it('an UNguarded apply_condition feeds pass-2 guards (is_raging chain works)', async () => {
		const g = await condGraph();
		const c = brute();
		c.play.effects = [
			{ iid: 'r', label: 'Raging', effects: ['apply_condition:rage'], positive: true },
		];
		const s = deriveSheet(c, g);
		// the species' `is_raging ? flat_bonus:ac+2` now applies
		expect(s.ac.trace.some((t) => t.source === 'Brute' && t.amount === 2)).toBe(true);
		// and the rage condition's own tokens expanded
		expect(s.abilities.str.save.trace.map((t) => t.source)).toContain('Raging → Rage');
	});

	it('names a condition once when what applied it carries the same name', async () => {
		const g = await condGraph();
		const c = brute();
		c.play.effects = [
			{ iid: 'r', label: 'Rage', effects: ['apply_condition:rage'], positive: true },
		];
		const sources = deriveSheet(c, g).abilities.str.save.trace.map((t) => t.source);
		expect(sources).toContain('Rage');
		expect(sources).not.toContain('Rage → Rage');
	});

	it('does NOT expand a condition row from the OTHER edition (A16(a) edition filter)', async () => {
		// `marked` here is a 5e row (+5 AC); a 5.5e character applying it must find NOTHING — before
		// the edition filter, both-roots-loaded would wrongly apply the 5e condition to the 5e char.
		const g = await makeTempContentRoot({
			'classes_srd.csv': [
				'id,systems,source,name_en,hit_die,saves',
				`barbarian,5.5e,${S},Barbarian,d12,"str,con"`,
			].join('\n'),
			'conditions_srd.csv': [
				'id,systems,source,name_en,effects,negative',
				`marked,5e,SRD 5.1,Marked,flat_bonus:ac+5,true`, // 5e ONLY
			].join('\n'),
		});
		const c = brute(); // a 5.5e character
		c.play.effects = [
			{ iid: 'm', label: 'Hex', effects: ['apply_condition:marked'], positive: false },
		];
		const s = deriveSheet(c, g);
		expect(s.ac.trace.map((t) => t.source)).not.toContain('Hex → Marked'); // the 5e +5 AC never lands
		expect(s.ac.value).toBe(12); // unarmored: 10 + dex_mod(14→+2), the wrong-edition +5 is ignored
	});
});

describe('deriveSheet · ability-score effects through the DAG (A10)', () => {
	async function abilityGraph(): Promise<ContentGraph> {
		const g = await makeTempContentRoot({
			'classes_srd.csv': [
				'id,systems,source,name_en,hit_die,saves',
				`monk,5.5e,${S},Monk,d8,"str,dex"`,
			].join('\n'),
			'species_srd.csv': [
				'id,systems,source,name_en,effects,size,speed,creature_type',
				// an expression and a guard on ability targets — resolved by the DAG (dex is safe to
				// guard on is_bloodied; CON would be a genuine cycle, tested separately below)
				`odd,5.5e,${S},Odd,flat_bonus:str+ceil(level/4); is_bloodied ? flat_bonus:dex+2,medium,30,humanoid`,
				`looper,5.5e,${S},Looper,is_bloodied ? flat_bonus:con+2,medium,30,humanoid`,
			].join('\n'),
			'items_srd.csv': [
				'id,systems,source,name_en,effects,category',
				`headband,5.5e,${S},Headband of Intellect,set_override:int:19,wondrous`,
			].join('\n'),
		});
		return g;
	}
	function odd(species = 'odd'): Character {
		const c = newCharacter('odd', 'Odd', '5.5e');
		c.build.species = `species:${S}:${species}`;
		c.build.classes = [classRow({ class: `class:${S}:monk`, level: 8 })];
		c.build.abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
		return c;
	}

	it('applies an expression-valued ability bonus, traced through the pipeline', async () => {
		const g = await abilityGraph();
		const s = deriveSheet(characterSchema.parse(odd()), g);
		expect(s.abilities.str.score.value).toBe(12); // 10 + ceil(8/4)
		expect(s.abilities.str.score.trace.map((t) => t.source)).toContain('Odd');
		expect(s.abilities.str.mod).toBe(1); // and the modifier cascades
	});

	it('applies a guarded ability bonus only when the guard holds', async () => {
		const g = await abilityGraph();
		const healthy = odd();
		healthy.play.hp = { current: 50, max: 50, temp: 0 };
		expect(deriveSheet(characterSchema.parse(healthy), g).abilities.dex.score.value).toBe(10);
		const bloodied = odd();
		bloodied.play.hp = { current: 10, max: 50, temp: 0 };
		expect(deriveSheet(characterSchema.parse(bloodied), g).abilities.dex.score.value).toBe(12);
	});

	it('applies set_override on a score (Headband of Intellect) with provenance', async () => {
		const g = await abilityGraph();
		const c = odd();
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:headband`, qty: 1, equipped: true, attuned: false }),
		];
		const s = deriveSheet(characterSchema.parse(c), g);
		expect(s.abilities.int.score.value).toBe(19);
		expect(s.abilities.int.mod).toBe(4);
		expect(s.abilities.int.score.trace.map((t) => t.source)).toContain('Headband of Intellect');
		expect(s.deriveIssues).toEqual([]);
	});

	it('a +1/+2/+3 item folds the bonus the PLAYER answered, and nothing until they answer', async () => {
		const g = await makeTempContentRoot({
			'classes_srd.csv': [
				'id,systems,source,name_en,hit_die,saves',
				`monk,5.5e,${S},Monk,d8,"str,dex"`,
			].join('\n'),
			'items_srd.csv': [
				'id,systems,source,name_en,effects,category,bonus_choice',
				`plus_armor,5.5e,${S},"Armor, +1, +2, or +3",flat_bonus:ac+item_bonus,armor,"rare:1,very_rare:2,legendary:3"`,
			].join('\n'),
		});
		const worn = (bonus?: number) => {
			const c = newCharacter('p', 'Plus', '5.5e');
			c.build.classes = [classRow({ class: `class:${S}:monk`, level: 1 })];
			c.build.abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
			c.build.inventory = [
				inventoryRow({
					item: `item:${S}:plus_armor`,
					qty: 1,
					equipped: true,
					attuned: false,
					...(bonus === undefined ? {} : { bonus }),
				}),
			];
			return deriveSheet(characterSchema.parse(c), g);
		};
		// unanswered grants nothing: the app does not pick the smallest on the player's behalf
		const unanswered = worn();
		const answered = worn(3);
		expect(answered.ac.value - unanswered.ac.value).toBe(3);
		expect(worn(1).ac.value - unanswered.ac.value).toBe(1);
		expect(answered.deriveIssues).toEqual([]);
	});

	it('an item whose row asks a TYPE folds the one the player answered, and nothing until they do', async () => {
		const g = await makeTempContentRoot({
			'classes_srd.csv': [
				'id,systems,source,name_en,hit_die,saves',
				`druid,5.5e,${S},Druid,d8,"int,wis"`,
			].join('\n'),
			'items_srd.csv': [
				'id,systems,source,name_en,effects,category,choice_options',
				// the scale mail's own +1 rides beside the answer, so it must fold either way
				`dragon_mail,5.5e,${S},Dragon Scale Mail,"flat_bonus:ac+1;damage_sensitivity:resist:item_choice",armor,"cold,fire,lightning"`,
			].join('\n'),
		});
		const worn = (choice?: string) => {
			const c = newCharacter('d', 'Druid', '5.5e');
			c.build.classes = [classRow({ class: `class:${S}:druid`, level: 1 })];
			c.build.abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
			c.build.inventory = [
				inventoryRow({
					item: `item:${S}:dragon_mail`,
					qty: 1,
					equipped: true,
					attuned: false,
					...(choice === undefined ? {} : { choice }),
				}),
			];
			return deriveSheet(characterSchema.parse(c), g);
		};
		const unanswered = worn();
		const answered = worn('fire');
		// unanswered resists NOTHING — the app does not pick a damage type on the player's behalf,
		// and the word itself must never reach the sheet as though it were a type
		expect(unanswered.damageSensitivities.resist).toEqual([]);
		expect(answered.damageSensitivities.resist).toEqual(['fire']);
		expect(worn('cold').damageSensitivities.resist).toEqual(['cold']);
		// the row's OWN bonus folds either way: it asked nothing
		expect(unanswered.ac.value).toBe(answered.ac.value);
		expect(answered.ac.trace.map((t) => t.source)).toContain('Dragon Scale Mail');
		expect(answered.deriveIssues).toEqual([]);
		expect(unanswered.deriveIssues).toEqual([]);
	});

	it('states what an ATTACKER rolling at you gets, and changes no roll of yours', async () => {
		const g = await makeTempContentRoot({
			'classes_srd.csv': [
				'id,systems,source,name_en,hit_die,saves',
				`rogue,5.5e,${S},Rogue,d8,"dex,int"`,
			].join('\n'),
			'items_srd.csv': [
				'id,systems,source,name_en,effects,category,tags',
				`cloak,5.5e,${S},Cloak of Displacement,disadvantage:attacked,wondrous,attunement`,
				`guard,5.5e,${S},Spellguard Shield,disadvantage:attacked.spell,shield,attunement`,
			].join('\n'),
		});
		const c = newCharacter('r', 'Rue', '5.5e');
		c.build.classes = [classRow({ class: `class:${S}:rogue`, level: 1 })];
		c.build.abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:cloak`, qty: 1, equipped: true, attuned: true }),
			inventoryRow({ item: `item:${S}:guard`, qty: 1, equipped: true, attuned: true }),
		];
		const sheet = deriveSheet(characterSchema.parse(c), g);
		expect(sheet.incomingAttacks).toEqual([
			{ swing: 'disadvantage', source: 'Cloak of Displacement' },
			{ swing: 'disadvantage', source: 'Spellguard Shield', scope: 'spell' },
		]);
		// and NOTHING of the character's own rolls moved: we do not roll the monster's dice, so a
		// disadvantage aimed at them must never reach the attack they throw
		const facts = sheet.facts;
		expect(rollEffectsFor(facts, 'attack').disadvantage).toBe(false);
		expect(rollEffectsFor(facts, 'd20_tests').disadvantage).toBe(false);
		expect(sheet.deriveIssues).toEqual([]);
	});

	it('a QUALIFIED defence is stated, and never folded into the plain number', async () => {
		const g = await makeTempContentRoot({
			'classes_srd.csv': [
				'id,systems,source,name_en,hit_die,saves',
				`cleric,5.5e,${S},Cleric,d8,"wis,cha"`,
			].join('\n'),
			'items_srd.csv': [
				'id,systems,source,name_en,effects,category,tags',
				`arrow_shield,5.5e,${S},Arrow-Catching Shield,flat_bonus:ac.ranged+2,shield,attunement`,
				`mantle,5.5e,${S},Mantle of Spell Resistance,advantage:saves.spell,wondrous,attunement`,
			].join('\n'),
		});
		const c = newCharacter('c', 'Cleric', '5.5e');
		c.build.classes = [classRow({ class: `class:${S}:cleric`, level: 1 })];
		c.build.abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
		c.build.inventory = [
			inventoryRow({ item: `item:${S}:arrow_shield`, qty: 1, equipped: true, attuned: true }),
			inventoryRow({ item: `item:${S}:mantle`, qty: 1, equipped: true, attuned: true }),
		];
		const sheet = deriveSheet(characterSchema.parse(c), g);
		// the statements are THERE
		expect(sheet.qualifiedDefenses).toEqual([
			{ target: 'ac', scope: 'ranged', amount: 2, source: 'Arrow-Catching Shield' },
			{ target: 'saves', scope: 'spell', swing: 'advantage', source: 'Mantle of Spell Resistance' },
		]);
		// and NOTHING unqualified moved: +2 AC against ranged is not +2 AC, and advantage on saves
		// against spells is not advantage on a Strength save
		expect(sheet.ac.value).toBe(10);
		// the shield itself may sit in the trace — it IS the shield being worn — but never with the +2
		// it only has against ranged attacks
		expect(sheet.ac.trace.some((t) => t.source === 'Arrow-Catching Shield' && t.amount === 2)).toBe(
			false,
		);
		expect(rollEffectsFor(sheet.facts, 'save.str').advantage).toBe(false);
		expect(JSON.stringify(sheet.abilities.str.save.notes ?? [])).not.toContain('Mantle');
		expect(sheet.deriveIssues).toEqual([]);
	});

	it('a +1/+2/+3 WEAPON reads the answer too, on the path its own bonus takes', async () => {
		const g = await makeTempContentRoot({
			'classes_srd.csv': [
				'id,systems,source,name_en,hit_die,saves',
				`fighter,5.5e,${S},Fighter,d10,"str,con"`,
			].join('\n'),
			'items_srd.csv': [
				'id,systems,source,name_en,effects,category,tags,damage,bonus_choice',
				`longsword,5.5e,${S},Longsword,,weapon,"martial, melee",1d8 slashing,`,
				`plus_sword,5.5e,${S},"Weapon, +1, +2, or +3",flat_bonus:attack+item_bonus;flat_bonus:damage+item_bonus,weapon,"martial, melee",1d8 slashing,"1,2,3"`,
			].join('\n'),
		});
		const swung = (bonus?: number) => {
			const c = newCharacter('f', 'Fighter', '5.5e');
			c.build.classes = [classRow({ class: `class:${S}:fighter`, level: 1 })];
			c.build.abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
			c.build.inventory = [
				inventoryRow({
					item: `item:${S}:plus_sword`,
					qty: 1,
					equipped: true,
					attuned: false,
					...(bonus === undefined ? {} : { bonus }),
				}),
			];
			const sheet = deriveSheet(characterSchema.parse(c), g);
			return computeAttacks(characterSchema.parse(c), sheet, g);
		};
		const none = swung()[0];
		const two = swung(2)[0];
		expect(none && two && two.toHit - none.toHit).toBe(2);
		// and the bonus reads as a number rather than the raw token it used to degrade to
		expect(JSON.stringify(two?.notes ?? [])).not.toContain('item_bonus');
	});

	it('clamps the effective score to the 0..30 pipeline cap', async () => {
		const g = await abilityGraph();
		const c = odd();
		c.play.effects = [
			{ iid: 'b', label: 'Typo', effects: ['flat_bonus:str+1000000'], positive: true },
		];
		const s = deriveSheet(characterSchema.parse(c), g);
		expect(s.abilities.str.score.value).toBe(30);
	});

	it('flags a CON bonus guarded on is_bloodied as a dependency cycle (CON feeds hp_max)', async () => {
		const g = await abilityGraph();
		const c = odd('looper');
		c.play.hp = { current: 10, max: 50, temp: 0 };
		const s = deriveSheet(characterSchema.parse(c), g);
		expect(s.abilities.con.score.value).toBe(10); // not applied — no fixpoint iteration
		expect(s.deriveIssues.some((i) => (i.detail ?? '').includes('dependency cycle'))).toBe(true);
	});
});

describe('deriveSheet · spellcasting_mod reads the carrying class (SPEC4)', () => {
	async function multiGraph(): Promise<ContentGraph> {
		const g = await makeTempContentRoot({
			'classes_srd.csv': [
				'id,systems,source,name_en,hit_die,saves,caster,spell_ability',
				`wizard,5.5e,${S},Wizard,d6,"int,wis",full,int`,
				`cleric,5.5e,${S},Cleric,d8,"wis,cha",full,wis`,
			].join('\n'),
			'class_features_srd.csv': [
				'id,systems,source,name_en,effects,class_id,level,subclass_id',
				// a cleric feature reading spellcasting_mod — must use WIS, not the primary (wizard/INT)
				`blessed_ward,5.5e,${S},Blessed Ward,flat_bonus:save.wis+spellcasting_mod,cleric,1,`,
			].join('\n'),
		});
		expect(g.issues.filter((i) => i.level === 'error')).toEqual([]);
		return g;
	}

	it('a class feature token uses ITS class casting mod; runtime tokens use the primary caster', async () => {
		const g = await multiGraph();
		const c = newCharacter('multi', 'Multi', '5.5e');
		c.build.classes = [
			classRow({ class: `class:${S}:wizard`, level: 3 }), // primary caster (higher level)
			classRow({ class: `class:${S}:cleric`, level: 2 }),
		];
		c.build.abilities = { str: 10, dex: 10, con: 10, int: 16, wis: 14, cha: 10 };
		// a runtime (unscoped) token: primary caster = wizard → INT +3
		c.play.effects = [
			{
				iid: 'u',
				label: 'Focus',
				effects: ['flat_bonus:save.str+spellcasting_mod'],
				positive: true,
			},
		];
		const s = deriveSheet(characterSchema.parse(c), g);
		const wisSave = s.abilities.wis.save.trace.find((t) => t.source === 'Blessed Ward');
		expect(wisSave?.amount).toBe(2); // cleric feature → WIS mod (+2), NOT wizard INT (+3)
		const strSave = s.abilities.str.save.trace.find((t) => t.source === 'Focus');
		expect(strSave?.amount).toBe(3); // unscoped → primary caster (wizard, INT +3)
	});
});

describe('deriveSheet · set_override with a dice value degrades to a note', () => {
	it('never silently drops the token', async () => {
		const g = await makeTempContentRoot({
			'classes_srd.csv': [
				'id,systems,source,name_en,hit_die,saves',
				`monk,5.5e,${S},Monk,d8,"str,dex"`,
			].join('\n'),
		});
		const c = newCharacter('x', 'X', '5.5e');
		c.build.classes = [classRow({ class: `class:${S}:monk`, level: 1 })];
		c.build.abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
		c.play.effects = [
			{ iid: 'd', label: 'Weird', effects: ['set_override:ac:1d6'], positive: true },
		];
		const s = deriveSheet(characterSchema.parse(c), g);
		expect(s.ac.value).toBe(10); // base unarmored, override NOT applied
		expect(s.ac.notes?.map((n) => n.text).join(' ')).toContain('unresolved');
	});
});

describe('deriveSheet · L3 plugin pre-pass (stage 3½)', () => {
	afterEach(() => {
		clearPluginEvaluator();
		clearPluginMemo();
	});

	/** A fake evaluator whose one handler returns a fixed result object. */
	const fixed = (namespace: string, handlerName: string, result: unknown): PluginEvaluator => ({
		has: (n, f) => n === namespace && f === handlerName,
		call: () => ({ ok: true, resultJson: JSON.stringify(result), readPlay: false, steps: 0 }),
	});

	async function pluginGraph(): Promise<ContentGraph> {
		return makeTempContentRoot({
			'classes_srd.csv': [
				'id,systems,source,name_en,hit_die,saves',
				`monk,5.5e,${S},Monk,d8,"str,dex"`,
			].join('\n'),
			'items_srd.csv': [
				'id,systems,source,name_en,effects,category',
				`cursed_ring,5.5e,${S},Cursed Ring,plugin:test-ns:curse,ring`,
			].join('\n'),
			'conditions_srd.csv': [
				'id,systems,source,name_en,effects',
				`poisoned,5.5e,${S},Poisoned,disadvantage:attack`,
			].join('\n'),
		});
	}

	function ringWearer(): Character {
		return buildCharacter({
			id: 'x',
			name: 'X',
			build: {
				classes: [classRow({ class: `class:${S}:monk`, level: 1 })],
				abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
				inventory: [
					inventoryRow({ item: `item:${S}:cursed_ring`, qty: 1, equipped: true, attuned: false }),
				],
			},
		});
	}

	it('a returned apply_condition registers AND expands one level (its stat tokens apply)', async () => {
		registerPluginEvaluator(
			fixed('test-ns', 'curse', { tokens: ['apply_condition:poisoned'], notes: ['Cursed!'] }),
		);
		const s = deriveSheet(ringWearer(), await pluginGraph());
		expect(s.facts.conditions).toContain('poisoned');
		// the condition's OWN token (disadvantage:attack) folded — the §4.3 one-level expansion
		expect(s.facts.disadvantage.some((d) => d.target === 'attack' && d.source === 'Poisoned')).toBe(
			true,
		);
		expect(s.facts.pluginNotes).toEqual([{ source: 'Cursed Ring · test-ns', text: 'Cursed!' }]);
	});

	it('contributions fold into the sheet stat with ns-stamped provenance', async () => {
		registerPluginEvaluator(
			fixed('test-ns', 'curse', {
				contributions: { ac: [{ layer: 'item', op: 'add', amount: 2, label: 'Ward' }] },
			}),
		);
		const s = deriveSheet(ringWearer(), await pluginGraph());
		expect(s.ac.value).toBe(12); // 10 unarmored + 2
		expect(s.ac.trace.some((t) => t.source === 'test-ns: Ward')).toBe(true);
	});

	it('no evaluator → the token degrades to an inert note + a deriveIssue, sheet unbroken', async () => {
		const s = deriveSheet(ringWearer(), await pluginGraph());
		expect(s.ac.value).toBe(10);
		expect(s.facts.unknown.some((u) => u.token === 'plugin:test-ns:curse')).toBe(true);
		expect(s.deriveIssues.some((i) => (i.detail ?? '').includes('not available'))).toBe(true);
	});
});

describe('B26: class features attach across sources (homebrew extends an SRD class)', () => {
	// A user adds a PHB/homebrew feature for the SHIPPED SRD wizard — it carries their OWN source tag,
	// not "SRD 5.2.1". The old source-pin (f.source === classRow.source) dropped it; now the feature
	// query matches on class_id + edition, so it attaches. This is the whole-PHB support contract.
	const HB = 'My Homebrew';
	async function graphWithHomebrewFeature(): Promise<ContentGraph> {
		return makeTempContentRoot({
			'classes_srd.csv': [
				'id,systems,source,name_en,hit_die,saves,caster,spell_ability',
				`wizard,5.5e,${S},Wizard,d6,"int,wis",full,int`,
			].join('\n'),
			// a SEPARATE file with a DIFFERENT source tag — the homebrew the user drops in
			'class_features_homebrew.csv': [
				'id,systems,source,name_en,effects,class_id,level,subclass_id',
				`focused_mind,5.5e,${HB},Focused Mind,flat_bonus:ac+5,wizard,1,`,
			].join('\n'),
		});
	}
	function plainWizard(): Character {
		return buildCharacter({
			id: 'gandalf',
			name: 'Gandalf',
			build: {
				classes: [classRow({ class: `class:${S}:wizard`, level: 1 })],
				abilities: { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 },
			},
		});
	}

	it('the homebrew feature (own source) reaches the SRD wizard — old source-pin no longer blocks it', async () => {
		const g = await graphWithHomebrewFeature();
		// featuresForClass is the ONE query owner (D18) — it must see the cross-source feature
		const wizardRow = g.get(`class:${S}:wizard`)!;
		expect(g.featuresForClass(wizardRow).some((f) => f.id === 'focused_mind')).toBe(true);
		// and it folds into the sheet: unarmored AC 10 + the feature's +5
		expect(deriveSheet(plainWizard(), g).ac.value).toBe(15);
	});

	it('B15 still governs: disabling the homebrew source drops the feature', async () => {
		const g = await graphWithHomebrewFeature();
		const filtered = deriveSheet(plainWizard(), g, (row) => row.source !== HB);
		expect(filtered.ac.value).toBe(10); // feature no longer applied
	});
});

describe('RV2: a same-(class,level,id) feature from two active sources folds ONCE, not twice', () => {
	const HB = 'My Homebrew';
	async function graphWithDupFeature(): Promise<ContentGraph> {
		return makeTempContentRoot({
			'classes_srd.csv': [
				'id,systems,source,name_en,hit_die,saves,caster,spell_ability',
				`wizard,5.5e,${S},Wizard,d6,"int,wis",full,int`,
			].join('\n'),
			'class_features_srd.csv': [
				'id,systems,source,name_en,effects,class_id,level,subclass_id',
				`ward,5.5e,${S},Ward,flat_bonus:ac+5,wizard,1,`,
			].join('\n'),
			// a homebrew row with the SAME feature id (an unresolved collision → both stay active)
			'class_features_homebrew.csv': [
				'id,systems,source,name_en,effects,class_id,level,subclass_id',
				`ward,5.5e,${HB},Ward (buffed),flat_bonus:ac+5,wizard,1,`,
			].join('\n'),
		});
	}
	function plainWizard(): Character {
		return buildCharacter({
			id: 'gandalf',
			name: 'Gandalf',
			build: {
				classes: [classRow({ class: `class:${S}:wizard`, level: 1 })],
				abilities: { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 },
			},
		});
	}

	it('applies the feature once (AC 15, not 20) and flags the duplicate', async () => {
		const g = await graphWithDupFeature();
		const sheet = deriveSheet(plainWizard(), g); // default: every row active
		expect(sheet.ac.value).toBe(15); // 10 unarmored + ONE +5, not both
		expect(sheet.deriveIssues.some((i) => i.token === 'class_feature:ward')).toBe(true);
	});
});
