import { describe, it, expect } from 'vitest';
import { makeTempContentRoot } from '../../test-support/fixtures';
import { NOTE_KEY as RULE_NOTE_KEY } from '#lib/rules/pipeline.ts';
import {
	AMENDMENT_KIND,
	NOTE_KEY,
	actionRuns,
	amendedAdvantage,
	rollFormulaEntry,
	rehydrateLogEntry,
	withoutLegacyAmendment,
	type RollAmendment,
	type RollLogEntry,
} from './roll';
import { describeAmendments, rollToastModel } from '#lib/dice/roll-toast.ts';
import {
	ADVANTAGE_MODE,
	DIE_ROLE,
	rollPool,
	type AdvantageMode,
	type Rolled,
	type RolledDie,
} from '#lib/rules/dice.ts';
import {
	rollEffectsFor,
	autoOutcome,
	conditionIdOf,
	effectTag,
	why,
	contributionText,
	effectTagResolved,
	pipClick,
	groupEffects,
	parseResourceEffect,
	rechargeLabel,
	durationToRounds,
	sayRounds,
	netAdvantage,
	remainingRounds,
	isEffectExpired,
	parseDamageParts,
	dealsDamage,
	formatDamageParts,
	applyDamageSensitivity,
	standardActions,
	weaponBonus,
	attackMeta,
	attackNotes,
	enhancementTokens,
	describeDerivedEffects,
	casterForSpell,
	preparedTalliesByClass,
	canTogglePreparedFor,
	type EffectInstance,
} from './helpers';
import { effectiveHpMax } from '#lib/rules/core.ts';
import { collectFacts } from '#lib/effects/collect-facts.ts';
import { computed, type Translate } from '#lib/rules/pipeline.ts';
import type { CharacterSheet } from '#lib/character/derive.ts';
import type { SpellcastingClass } from '#lib/character/spell-attribution.ts';

// rollEffectsFor reads the sheet's typed-facts object (D7), built from the RESOLVED effect list
// (never raw play.effects — B21); collectFacts is that one conversion.
const fx = (...tokens: string[]) => collectFacts([{ source: 'Test', layer: 'condition', tokens }]);

/** A spellcasting class carrying only what these helpers read. `classId`/`cap` are optional because
 *  `casterForSpell` never looks at them, while the prepared-tally helpers need both. */
const cls = (over: {
	classId?: string;
	className: string;
	dc: number;
	cap?: number;
	spells: string[];
}): SpellcastingClass =>
	({
		classId: over.classId,
		className: over.className,
		preparedCap: over.cap,
		saveDC: computed([{ source: 'x', layer: 'base', op: 'add', amount: over.dc }]),
		accessSpellIds: over.spells,
	}) as unknown as SpellcastingClass;
const sheetOf = (...classes: SpellcastingClass[]) =>
	({ spellcasting: { classes } }) as unknown as CharacterSheet;
const prep = (spell: string) => ({ spell, prepared: true, alwaysPrepared: false });

describe('enhancementTokens — a magic-weapon buff (item 7)', () => {
	it('spawns a +n attack AND damage bonus scoped to the one weapon touched', () => {
		expect(enhancementTokens(2, 'longsword')).toEqual([
			'flat_bonus:attack.longsword+2',
			'flat_bonus:damage.longsword+2',
		]);
	});
	it('produces nothing for a non-positive bonus', () => {
		expect(enhancementTokens(0, 'longsword')).toEqual([]);
		expect(enhancementTokens(-1, 'longsword')).toEqual([]);
	});
});

describe('A18 · casterForSpell (multiclass uses the spell class own DC)', () => {
	// a minimal sheet carrying only what casterForSpell reads

	it('returns the caster class whose list grants the spell', () => {
		const sheet = sheetOf(
			cls({ className: 'Wizard', dc: 16, spells: ['spell:x:fireball'] }),
			cls({ className: 'Cleric', dc: 13, spells: ['spell:x:cure_wounds'] }),
		);
		expect(casterForSpell(sheet, 'spell:x:cure_wounds')?.className).toBe('Cleric');
		expect(casterForSpell(sheet, 'spell:x:fireball')?.className).toBe('Wizard');
	});

	it('on an overlap the higher save DC wins; unknown spell falls back to the first class', () => {
		const sheet = sheetOf(
			cls({ className: 'Wizard', dc: 16, spells: ['spell:x:shield'] }),
			cls({ className: 'Cleric', dc: 13, spells: ['spell:x:shield'] }),
		);
		expect(casterForSpell(sheet, 'spell:x:shield')?.className).toBe('Wizard'); // DC 16 > 13
		expect(casterForSpell(sheet, 'spell:x:unknown')?.className).toBe('Wizard'); // fallback
	});
});

const contentWithCantrip = () =>
	makeTempContentRoot({
		'spells_x.csv': [
			'id,systems,source,name_en,level,school,casting_time,range,components,duration',
			'fire_bolt,5.5e,x,Fire Bolt,0,evocation,1 action,120 feet,V S,Instantaneous',
			'shield,5.5e,x,Shield,1,abjuration,1 reaction,Self,V S,1 round',
		],
	});

describe('A18-tail · preparedTalliesByClass (per-class prepared accounting)', () => {
	it('attributes each prepared spell to the class that grants it, counting per class', () => {
		const sheet = sheetOf(
			cls({
				classId: 'wizard',
				className: 'Wizard',
				dc: 16,
				cap: 9,
				spells: ['spell:x:fireball', 'spell:x:mage_armor'],
			}),
			cls({
				classId: 'cleric',
				className: 'Cleric',
				dc: 13,
				cap: 5,
				spells: ['spell:x:cure_wounds'],
			}),
		);
		const tallies = preparedTalliesByClass(
			[prep('spell:x:fireball'), prep('spell:x:mage_armor'), prep('spell:x:cure_wounds')],
			sheet,
			null,
		);
		expect(tallies).toEqual([
			{ classId: 'wizard', className: 'Wizard', count: 2, cap: 9 },
			{ classId: 'cleric', className: 'Cleric', count: 1, cap: 5 },
		]);
	});

	it('never counts a cantrip, even one whose entry says it is prepared', async () => {
		const sheet = sheetOf(
			cls({
				classId: 'wizard',
				className: 'Wizard',
				dc: 16,
				spells: ['spell:x:fire_bolt', 'spell:x:shield'],
			}),
		);
		const tallies = preparedTalliesByClass(
			[prep('spell:x:fire_bolt'), prep('spell:x:shield')],
			sheet,
			await contentWithCantrip(),
		);
		expect(tallies[0]?.count).toBe(1);
	});

	it('never counts always-prepared or unprepared spells; an overlap goes to the higher-DC class', () => {
		const sheet = sheetOf(
			cls({ classId: 'wizard', className: 'Wizard', dc: 16, cap: 9, spells: ['spell:x:shield'] }),
			cls({ classId: 'cleric', className: 'Cleric', dc: 13, cap: 5, spells: ['spell:x:shield'] }),
		);
		const tallies = preparedTalliesByClass(
			[
				prep('spell:x:shield'), // on both lists → attributed to Wizard (DC 16 > 13)
				{ spell: 'spell:x:bless', prepared: true, alwaysPrepared: true }, // free, never counts
				{ spell: 'spell:x:sleep', prepared: false, alwaysPrepared: false }, // not prepared
			],
			sheet,
			null,
		);
		expect(tallies.find((t) => t.classId === 'wizard')!.count).toBe(1);
		expect(tallies.find((t) => t.classId === 'cleric')!.count).toBe(0);
	});
});

describe('A18-tail · canTogglePreparedFor (the shared toggle seam — combat + spellbook)', () => {
	const entry = { prepared: false, alwaysPrepared: false };

	it('enforces the cap PER class — a full Wizard blocks a Wizard spell but not a Cleric one', () => {
		// Wizard cap 1 (already 1 prepared → full); Cleric cap 3 (0 prepared)
		const sheet = sheetOf(
			cls({
				classId: 'wizard',
				className: 'Wizard',
				dc: 16,
				cap: 1,
				spells: ['spell:x:magic_missile', 'spell:x:shield'],
			}),
			cls({
				classId: 'cleric',
				className: 'Cleric',
				dc: 13,
				cap: 3,
				spells: ['spell:x:cure_wounds'],
			}),
		);
		const spells = [prep('spell:x:magic_missile')]; // fills the Wizard cap

		// a second Wizard spell is blocked (that class is at cap)…
		const wiz = canTogglePreparedFor({
			spells,
			sheet,
			graph: null,
			entry,
			spellRef: 'spell:x:shield',
		});
		expect(wiz.ok).toBe(false);
		// the refusal is a catalog KEY, not a sentence — the toast says it where the translator is
		expect(wiz.ok === false && wiz.message?.key).toBe('combat.notice.preparedFull');
		// …but a Cleric spell still toggles (its own cap has room) — the classes[0] bug would block it
		expect(
			canTogglePreparedFor({
				spells,
				sheet,
				graph: null,
				entry,
				spellRef: 'spell:x:cure_wounds',
			}).ok,
		).toBe(true);
	});

	it('refuses a cantrip and an always-prepared entry outright', async () => {
		const withCantrip = await contentWithCantrip();
		const sheet = sheetOf(
			cls({
				classId: 'wizard',
				className: 'Wizard',
				dc: 16,
				cap: 5,
				spells: ['spell:x:fire_bolt'],
			}),
		);
		expect(
			canTogglePreparedFor({
				spells: [],
				sheet,
				graph: withCantrip,
				entry,
				spellRef: 'spell:x:fire_bolt',
			}).ok,
		).toBe(false);
		const always = { prepared: true, alwaysPrepared: true };
		expect(
			canTogglePreparedFor({
				spells: [],
				sheet,
				graph: null,
				entry: always,
				spellRef: 'spell:x:fire_bolt',
			}).ok,
		).toBe(false);
	});
});

describe('D9 · weaponBonus (per-weapon magic +X)', () => {
	it('folds a literal +1 into both attack and damage with a provenance note', () => {
		const w = weaponBonus(['flat_bonus:attack+1', 'flat_bonus:damage+1']);
		expect(w).toMatchObject({ attack: 1, damage: 1 });
		expect(w.notes?.map((n) => ('token' in n ? n.token : n.text))).toEqual([
			'+1 attack',
			'+1 damage',
		]);
	});

	it('a plain weapon (no effect tokens) yields a zero bonus and no note', () => {
		expect(weaponBonus([])).toEqual({ attack: 0, damage: 0 });
	});

	it('an UNtyped dice bonus degrades to a visible note, not a silent fold', () => {
		const w = weaponBonus(['flat_bonus:damage+1d6']); // no type slot → nowhere to put the part
		expect(w.damage).toBe(0);
		expect(w.extraParts).toBeUndefined();
		// the token travels whole, so the tag it becomes is worded where the translator is
		expect(w.notes).toEqual([{ token: 'flat_bonus:damage+1d6' }]);
	});

	it('attackNotes words every note in the READER’s language, the deferred token included', () => {
		const attack = {
			id: 'x',
			name: 'X',
			toHit: 0,
			damageParts: [],
			meta: { kinds: [], properties: [], propertyRows: [] },
			scopes: [],
			notes: [
				{ text: '+1 attack', key: 'combat.attacks.noteAttackBonus', params: { amount: '+1' } },
				{ token: 'flat_bonus:damage+1d6' },
			],
		};
		// a stand-in catalog: the keys say what they are, the token becomes a tag through effectTag
		const uk: Translate = (key, o) =>
			key === 'combat.attacks.noteAttackBonus'
				? `${String(o?.values?.amount)} до атаки`
				: key === 'combat.tag.damage'
					? 'Шкода'
					: (o?.default ?? key);
		expect(attackNotes(attack)).toBe('+1 attack; Damage +1d6');
		expect(attackNotes(attack, uk)).toBe('+1 до атаки; Шкода +1d6');
	});

	it('attackMeta words the tag NAMES and passes a tag VALUE through as data', () => {
		const greatsword = {
			id: 'g',
			name: 'G',
			toHit: 0,
			damageParts: [],
			scopes: [],
			meta: {
				kinds: ['martial', 'melee'],
				propertyRows: [],
				properties: [
					['thrown', '20/60'],
					['versatile', '1d10'],
				] as [string, string][],
			},
		};
		const uk: Translate = (key, o) =>
			({
				'itemTag.martial': 'військова',
				'itemTag.melee': 'ближня',
				'itemTag.versatile': 'універсальна',
			})[key] ??
			o?.default ??
			key;
		expect(attackMeta(greatsword)).toBe('martial melee · thrown 20/60 · versatile 1d10');
		expect(attackMeta(greatsword, uk)).toBe('військова ближня · thrown 20/60 · універсальна 1d10');
	});

	it('D9-tail · a TYPED dice bonus (flaming) becomes its own extra damage part', () => {
		const w = weaponBonus(['flat_bonus:damage:fire+1d6']);
		expect(w.damage).toBe(0); // not folded into the weapon's base type
		expect(w.extraParts).toEqual([{ pool: { 6: 1 }, mod: 0, type: 'fire' }]);
	});

	it('D9-tail · a TYPED flat bonus becomes its own extra part (not folded into base damage)', () => {
		const w = weaponBonus(['flat_bonus:damage:radiant+2']);
		expect(w.damage).toBe(0);
		expect(w.extraParts).toEqual([{ pool: {}, mod: 2, type: 'radiant' }]);
	});

	it('ignores tokens that are not attack/damage flat bonuses', () => {
		expect(weaponBonus(['damage_sensitivity:resist:fire', 'grant_resource:ki'])).toEqual({
			attack: 0,
			damage: 0,
		});
	});
});

describe('why — a rule note reads through the translator the caller passes', () => {
	const computed = {
		value: 5,
		trace: [{ source: 'Base', layer: 'base' as const, op: 'add' as const, amount: 5 }],
		notes: [
			{ text: 'Encumbered at 100 lb (−10 ft)', key: 'provenance.encumbered', params: { lb: 100 } },
		],
	};

	it('renders the note VERBATIM with no translator — the node-test view', () => {
		expect(why(computed)).toBe('Base +5 · Encumbered at 100 lb (−10 ft)');
	});

	it('hands the key and its values to the translator when the UI passes one', () => {
		const seen: { key: string; values?: Record<string, string | number> }[] = [];
		const t = (key: string, o?: { values?: Record<string, string | number> }) => {
			seen.push({ key, ...(o?.values ? { values: o.values } : {}) });
			return 'ПЕРЕВАНТАЖЕНО';
		};
		expect(why(computed, t)).toBe('Base +5 · ПЕРЕВАНТАЖЕНО');
		expect(seen).toEqual([{ key: 'provenance.encumbered', values: { lb: 100 } }]);
	});

	it('names the affected skill in the reader’s language', () => {
		const flagged = {
			...computed,
			notes: [
				{
					text: 'Poisoned: disadvantage on skill.stealth',
					key: RULE_NOTE_KEY.disadvantage,
					params: { source: 'Poisoned', target: 'skill.stealth' },
				},
			],
		};
		expect(why(flagged)).toBe('Base +5 · Poisoned: disadvantage on Stealth');
		expect(
			why(flagged, (key, options) => {
				if (key === 'skillName.stealth') return 'Непомітність';
				return String(options?.values?.target);
			}),
		).toBe('Base +5 · Непомітність');
	});
});

describe('why — a contribution the ENGINE wrote reads through the translator too', () => {
	// the shape `abilityContribution` produces: the English beside the keys, and one values bag
	const computed = {
		value: 3,
		trace: [
			{
				source: 'DEX mod',
				layer: 'ability' as const,
				op: 'add' as const,
				amount: 3,
				note: 'DEX 16',
				key: 'provenance.source.abilityMod.dex',
				noteKey: 'provenance.source.abilityScore.dex',
				params: { score: 16 },
			},
			// a magic item's own name is DATA: no key, so it passes through in any language
			{ source: 'Cloak of Protection', layer: 'item' as const, op: 'add' as const, amount: 1 },
		],
	};

	it('says the English with no translator, source and detail alike', () => {
		expect(why(computed)).toBe('DEX mod +3 (DEX 16), Cloak of Protection +1');
	});

	it('translates the keyed source and its detail, and leaves the content row alone', () => {
		const t = (key: string, o?: { values?: Record<string, string | number> }) =>
			({
				'provenance.source.abilityMod.dex': 'мод. СПР',
				'provenance.source.abilityScore.dex': `СПР ${String(o?.values?.score)}`,
			})[key] ?? key;
		expect(why(computed, t)).toBe('мод. СПР +3 (СПР 16), Cloak of Protection +1');
	});
});

describe('contributionText — a value that sets the number is not an addend', () => {
	const from = (op: 'add' | 'set' | 'floor' | 'cap', amount: number) =>
		contributionText({ source: 'Wolf', layer: 'override', op, amount });

	it('an addend carries its sign; a set, a floor and a cap carry their symbol and the bare value', () => {
		expect(from('add', 2)).toBe('Wolf +2');
		expect(from('set', 13)).toBe('Wolf = 13');
		expect(from('floor', 19)).toBe('Wolf ≥ 19');
		expect(from('cap', 20)).toBe('Wolf ≤ 20');
	});
});

describe('B14 · describeDerivedEffects (content-borne facts for the panel)', () => {
	it('groups item/feature numeric facts by source and formats from FACT FIELDS (not the token)', () => {
		const facts = collectFacts([
			{ source: 'Ring of Protection', layer: 'item', tokens: ['flat_bonus:ac+1'] },
			{ source: 'Belt', layer: 'item', tokens: ['set_override:str:19:floor'] },
			{ source: 'Homebrew', layer: 'feature', tokens: ['teleport:far'] },
		]);
		const d = describeDerivedEffects(facts);
		expect(d.groups.find((g) => g.source === 'Ring of Protection')?.tags).toContain('AC +1');
		expect(d.groups.find((g) => g.source === 'Belt')?.tags).toContain('STR ≥ 19');
		expect(d.unknown).toContainEqual({ source: 'Homebrew', token: 'teleport:far' });
	});

	it('excludes runtime (condition-layer) facts so it does not duplicate the buff/debuff rows', () => {
		const facts = collectFacts([
			{ source: 'Bless', layer: 'condition', tokens: ['flat_bonus:saves+1'] },
		]);
		expect(describeDerivedEffects(facts).groups).toHaveLength(0);
	});
});

describe('effectTagResolved — resolved value for an expression-valued token (the "Damage +" fix)', () => {
	const rageDamage = 'flat_bonus:damage+step(class_level.barbarian, 1->2, 9->3, 16->4)';

	it('effectTag alone can only show a bare "Damage +" for an expression value', () => {
		expect(effectTag(rageDamage)).toBe('Damage +');
	});

	it('with the derive-resolved fact it shows the concrete amount ("Damage +2")', () => {
		const facts = {
			numeric: [
				{
					target: 'damage',
					op: 'add' as const,
					layer: 'condition' as const,
					source: 'Rage',
					token: rageDamage,
					amount: 2,
				},
			],
		};
		expect(effectTagResolved(rageDamage, facts)).toBe('Damage +2');
	});

	it('falls back to the literal tag when no matching fact', () => {
		expect(effectTagResolved('flat_bonus:ac+2', { numeric: [] })).toBe('AC +2');
	});
});

describe('A14 · effectiveHpMax (manual override + hp_max effects)', () => {
	// a sheet max of 30 (base) with Aid stacking +5 at the condition layer
	const withAid = computed([
		{ source: 'Hit dice + CON', layer: 'base', op: 'add', amount: 30 },
		{ source: 'Aid', layer: 'condition', op: 'add', amount: 5 },
	]);
	const noAid = computed([{ source: 'Hit dice + CON', layer: 'base', op: 'add', amount: 30 }]);

	it('manual null → the sheet value verbatim', () => {
		expect(effectiveHpMax(null, withAid)).toBe(35);
		expect(effectiveHpMax(null, noAid)).toBe(30);
	});

	it('a manual max replaces the base but Aid still stacks on top', () => {
		expect(effectiveHpMax(40, withAid)).toBe(45); // 40 + Aid 5, NOT silently 40
	});

	it('when Aid expires the effect layer is gone, so the manual max stands alone', () => {
		expect(effectiveHpMax(40, noAid)).toBe(40);
	});
});

describe('pipClick — one click-to-set model (available left, spent right)', () => {
	it('clicking an available pip spends it + everything to its right', () => {
		expect(pipClick(0, 2, 3)).toBe(1); // [F F F] click rightmost available → 1 spent
		expect(pipClick(0, 0, 3)).toBe(3); // [F F F] click leftmost → all spent
		expect(pipClick(1, 1, 3)).toBe(2); // [F F S] click pip 1 → 2 spent
	});
	it('clicking a spent pip restores it + everything to its left', () => {
		expect(pipClick(3, 2, 3)).toBe(0); // [S S S] click rightmost spent → all restored
		expect(pipClick(3, 0, 3)).toBe(2); // [S S S] click leftmost spent → 1 restored
	});
	it('is the same formula the spell-slot handler already used (regression guard)', () => {
		const slot = (full: number, spent: number, i: number) =>
			i < full - spent ? full - i : full - i - 1;
		for (let full = 1; full <= 5; full++)
			for (let spent = 0; spent <= full; spent++)
				for (let i = 0; i < full; i++) expect(pipClick(spent, i, full)).toBe(slot(full, spent, i));
	});
});

describe('autoOutcome — forced roll result (paralyzed → auto-fail STR/DEX saves)', () => {
	it('returns fail for a matched auto_fail target, null for an unmatched roll', () => {
		expect(autoOutcome(fx('auto_fail:save.str'), 'save.str')).toBe('fail');
		expect(autoOutcome(fx('auto_fail:save.str'), 'save.dex')).toBeNull();
		expect(autoOutcome(fx('auto_fail:save.str'), 'skill.athletics')).toBeNull();
	});
	it('fans out through the `saves` group but not to skills or attacks', () => {
		expect(autoOutcome(fx('auto_fail:saves'), 'save.wis')).toBe('fail');
		expect(autoOutcome(fx('auto_fail:saves'), 'skill.stealth')).toBeNull();
	});
	it('returns succeed for auto_succeed, with auto_fail winning a contradictory pair', () => {
		expect(autoOutcome(fx('auto_succeed:save.wis'), 'save.wis')).toBe('succeed');
		expect(autoOutcome(fx('auto_fail:save.wis', 'auto_succeed:save.wis'), 'save.wis')).toBe('fail');
	});
	it('is null when no forced-outcome effect is present', () => {
		expect(autoOutcome(fx('advantage:save.dex'), 'save.dex')).toBeNull();
	});
});

describe('conditionIdOf — the condition an effect applies (G2 info channel)', () => {
	const inst = (...effects: string[]) => ({ effects });
	it('extracts the id from an apply_condition token', () => {
		expect(conditionIdOf(inst('apply_condition:prone'))).toBe('prone');
		expect(conditionIdOf(inst('flat_bonus:ac+1', 'apply_condition:frightened'))).toBe('frightened');
	});
	it('is null for an effect that applies no condition', () => {
		expect(conditionIdOf(inst('flat_bonus:ac+2'))).toBeNull();
		expect(conditionIdOf(inst())).toBeNull();
	});
});

describe('effectTag — auto_fail / auto_succeed render readably in the panel', () => {
	it('tags the forced-outcome kinds', () => {
		expect(effectTag('auto_fail:save.str')).toBe('auto-fail · STR save');
		expect(effectTag('auto_succeed:save.wis')).toBe('auto-succeed · WIS save');
	});
});

describe('effectTag — every kind we ship has a formatter, so no panel row reads as its token', () => {
	it('tags the roll manips, the two markers and an event hook', () => {
		expect(effectTag('reroll:damage:2')).toBe('reroll ≤2 · Damage');
		expect(effectTag('min_die:d20_tests:10')).toBe('min 10 · all d20 tests');
		expect(effectTag('blocks_concentration')).toBe('blocks concentration');
		expect(effectTag('damage_reroll')).toBe('may reroll damage');
		expect(effectTag('regain_on_initiative:focus:4')).toBe('Focus +4 on initiative');
		expect(effectTag('on_event:turn_start:heal:5')).toBe('on turn start · heal:5');
	});
	it('a raging barbarian sees a sentence where the raw token used to be', () => {
		// the shipped `rage` condition carries it, in BOTH packs
		expect(effectTag('blocks_concentration')).not.toContain('_');
	});
});

describe('rollEffectsFor — advantage + bonus dice a roll picks up', () => {
	it('adds Bless (+1d4) and Bane (−1d4) group tokens to any save', () => {
		const r = rollEffectsFor(fx('flat_bonus:saves+1d4', 'flat_bonus:saves-1d4'), 'save.dex');
		expect(r.advantage).toBe(false);
		expect(r.bonusDice).toEqual([
			{ sides: 4, count: 1, sign: 1 },
			{ sides: 4, count: 1, sign: -1 },
		]);
	});

	it('fans "skills" group advantage out to a specific skill, not to saves', () => {
		expect(rollEffectsFor(fx('advantage:skills'), 'skill.stealth').advantage).toBe(true);
		expect(rollEffectsFor(fx('advantage:skills'), 'save.dex').advantage).toBe(false);
	});

	it('matches an exact target and ignores a different one', () => {
		expect(rollEffectsFor(fx('advantage:save.dex'), 'save.dex').advantage).toBe(true);
		expect(rollEffectsFor(fx('advantage:save.dex'), 'save.con').advantage).toBe(false);
	});

	it('ignores flat numeric bonuses (those fold into the modifier, not the dice)', () => {
		expect(rollEffectsFor(fx('flat_bonus:save.dex+2'), 'save.dex').bonusDice).toEqual([]);
	});
});

describe('effectTag — readable tags for the effects panel', () => {
	it('prettifies dotted flat_bonus targets', () => {
		expect(effectTag('flat_bonus:ac+2')).toBe('AC +2');
		expect(effectTag('flat_bonus:save.dex+1')).toBe('DEX save +1');
		expect(effectTag('flat_bonus:skill.stealth-1')).toBe('Stealth −1');
	});
	it('short-forms the other vocab kinds', () => {
		expect(effectTag('set_override:ac:13')).toBe('AC = 13');
		expect(effectTag('damage_sensitivity:resist:fire')).toBe('resist · fire');
		expect(effectTag('apply_condition:poisoned')).toBe('Poisoned');
	});
});

const eff = (over: Partial<EffectInstance> & { iid: string; label: string }): EffectInstance => ({
	effects: [],
	positive: false,
	...over,
});

describe('groupEffects — Buffs / Debuffs / Resources split', () => {
	const bless = eff({
		iid: 'bless',
		label: 'Bless',
		effects: ['flat_bonus:saves+1d4'],
		positive: true,
	});
	const bane = eff({
		iid: 'bane',
		label: 'Bane',
		effects: ['flat_bonus:saves-1d4'],
		positive: false,
	});
	const arcane = eff({
		iid: 'ar',
		label: 'Arcane Recovery',
		effects: ['grant_resource:arcane_recovery:1:long'], // snake id (E3)
		positive: true, // still lands in Resources, not Buffs
	});
	const g = groupEffects([bless, bane, arcane]);

	it('puts positive non-resource effects in buffs', () => {
		expect(g.buffs.map((e) => e.iid)).toEqual(['bless']);
	});
	it('puts negative non-resource effects in debuffs', () => {
		expect(g.debuffs.map((e) => e.iid)).toEqual(['bane']);
	});
	it('routes grant_resource effects to resources regardless of the positive flag', () => {
		expect(g.resources).toHaveLength(1);
		expect(g.resources[0]).toMatchObject({
			id: 'arcane_recovery',
			max: 1,
			recharge: { trigger: 'long', amount: 'all' },
		});
	});
});

describe('parseResourceEffect + rechargeLabel', () => {
	it('resolves a fully-specified grant_resource token', () => {
		const r = parseResourceEffect(
			eff({
				iid: 'cd',
				label: 'Channel Divinity',
				effects: ['grant_resource:channel_divinity:2:short'], // snake id (E3)
			}),
		);
		expect(r).toMatchObject({
			name: 'Channel Divinity',
			id: 'channel_divinity',
			max: 2,
			recharge: { trigger: 'short', amount: 'all' },
		});
	});
	it('returns null for a non-resource effect', () => {
		expect(
			parseResourceEffect(eff({ iid: 'x', label: 'Bless', effects: ['flat_bonus:ac+2'] })),
		).toBeNull();
	});
	// the KEY, not the word: a recharge chip reads in the player's language, so the catalog owns the
	// wording and this only guards that every policy has a key of its own
	it('names a catalog key per recharge policy, and says a partial amount', () => {
		expect(rechargeLabel({ trigger: 'long', amount: 'all' })).toEqual({
			key: 'combat.recharge.long',
		});
		expect(rechargeLabel({ trigger: 'short', amount: 'all' })).toEqual({
			key: 'combat.recharge.short',
		});
		// `short_one` on disk IS short + one use back, and the chip says so with the amount in it
		expect(rechargeLabel({ trigger: 'short', amount: '1' })).toEqual({
			key: 'combat.recharge.shortAmount',
			values: { amount: '1' },
		});
		expect(rechargeLabel({ trigger: 'dawn', amount: '1d6+1' })).toEqual({
			key: 'combat.recharge.dawnAmount',
			values: { amount: '1d6+1' },
		});
	});
});

describe('rollEffectsFor — disadvantage + flat (EFX-1)', () => {
	it('collects disadvantage for the matching key', () => {
		const out = rollEffectsFor(fx('disadvantage:skill.stealth'), 'skill.stealth');
		expect(out.disadvantage).toBe(true);
		expect(out.advantage).toBe(false);
	});
	it('sums flat bonuses for attack/damage keys', () => {
		expect(rollEffectsFor(fx('flat_bonus:attack+2'), 'attack').flat).toBe(2);
		expect(rollEffectsFor(fx('flat_bonus:damage+2', 'flat_bonus:damage+1'), 'damage').flat).toBe(3);
	});
	it('§A: a weapon-scoped attack bonus is SKIPPED here (it folds per-weapon in computeAttacks)', () => {
		// Archery would otherwise double-count: computeAttacks bakes it into at.toHit, then attackRoll
		// adds fx.flat on top — so the roll path must ignore scoped facts.
		expect(rollEffectsFor(fx('flat_bonus:attack:ranged+2'), 'attack').flat).toBe(0);
		expect(
			rollEffectsFor(fx('flat_bonus:attack:ranged+2', 'flat_bonus:attack+1'), 'attack').flat,
		).toBe(1);
	});
	it('§B: a weapon-scoped min_die (GWF) applies only when the weapon carries EVERY scope tag', () => {
		const gwf = fx('min_die:damage:two_handed,melee:3');
		// a two-handed melee weapon (greatsword) → the floor applies
		expect(rollEffectsFor(gwf, 'damage', new Set(['two_handed', 'melee', 'martial'])).minDie).toBe(
			3,
		);
		// a two-handed RANGED weapon (longbow) is missing 'melee' → no floor
		expect(rollEffectsFor(gwf, 'damage', new Set(['two_handed', 'ranged'])).minDie).toBeUndefined();
		// a non-weapon roll (no scope set supplied) never picks up a scoped fact
		expect(rollEffectsFor(gwf, 'damage').minDie).toBeUndefined();
		// an UNscoped min_die still applies everywhere (no regression)
		expect(rollEffectsFor(fx('min_die:damage:3'), 'damage').minDie).toBe(3);
	});
	it('netAdvantage: advantage and disadvantage cancel to a straight roll', () => {
		expect(netAdvantage({ advantage: true, disadvantage: false })).toBe(1);
		expect(netAdvantage({ advantage: false, disadvantage: true })).toBe(-1);
		expect(netAdvantage({ advantage: true, disadvantage: true })).toBe(0);
		expect(netAdvantage({ advantage: false, disadvantage: false })).toBe(0);
	});
});

describe('effect expiry math (EFX-4)', () => {
	const e = (durationRounds?: number, startedRound?: number): EffectInstance => ({
		iid: 'x',
		label: 'X',
		effects: [],
		positive: true,
		...(durationRounds != null ? { durationRounds } : {}),
		...(startedRound != null ? { startedRound } : {}),
	});
	it('remainingRounds counts down from the start round and floors at 0', () => {
		expect(remainingRounds(e(3, 2), 2)).toBe(3);
		expect(remainingRounds(e(3, 2), 4)).toBe(1);
		expect(remainingRounds(e(3, 2), 9)).toBe(0);
		expect(remainingRounds(e(), 5)).toBeNull(); // indefinite
	});
	it('isEffectExpired flips exactly when the duration is used up', () => {
		expect(isEffectExpired(e(2, 1), 2)).toBe(false);
		expect(isEffectExpired(e(2, 1), 3)).toBe(true);
		expect(isEffectExpired(e(), 99)).toBe(false); // indefinite never expires
	});
});

describe('sayRounds — rounds in the words a table uses', () => {
	// the key and its values, so the assertion reads the choice rather than a catalog's wording
	const say = (key: string, o?: { values?: Record<string, string | number> }) =>
		`${key.split('.').at(-1) ?? ''}:${String(o?.values?.n ?? o?.values?.said ?? '')}`;
	it('picks the largest unit that divides evenly', () => {
		expect(sayRounds(432000, say)).toBe('day:30');
		expect(sayRounds(4800, say)).toBe('hour:8');
		expect(sayRounds(100, say)).toBe('minute:10');
	});
	it('rounds a countdown UP and marks it approximate, so it never drops to a bare round count', () => {
		expect(sayRounds(4799, say)).toBe('approx:hour:8');
		expect(sayRounds(11, say)).toBe('approx:minute:2');
	});
	it('stays in rounds at combat scale', () => {
		expect(sayRounds(10, say)).toBe('round:10');
		expect(sayRounds(3, say)).toBe('round:3');
	});
});

describe('durationToRounds — spell duration text → rounds (1 round = 6 s)', () => {
	it('maps rounds / minutes / hours / days', () => {
		expect(durationToRounds('1 round')).toBe(1);
		expect(durationToRounds('1 minute')).toBe(10);
		expect(durationToRounds('Concentration, up to 10 minutes')).toBe(100);
		expect(durationToRounds('8 hours')).toBe(4800);
		expect(durationToRounds('1 day')).toBe(14400);
	});
	it('returns null for durations that are not round-mappable', () => {
		expect(durationToRounds('Instantaneous')).toBeNull();
		expect(durationToRounds('Until dispelled')).toBeNull();
		expect(durationToRounds('')).toBeNull();
	});
});

describe('parseDamageParts — typed dice pool + flat mod (A7: a bonus die is not a flat mod)', () => {
	it('splits a single die, its flat mod, and its type', () => {
		expect(parseDamageParts('1d8 +3 slashing')).toEqual([
			{ pool: { 8: 1 }, mod: 3, type: 'slashing' },
		]);
	});

	it('handles the unicode minus signed() emits', () => {
		expect(parseDamageParts('1d6 −1 bludgeoning')).toEqual([
			{ pool: { 6: 1 }, mod: -1, type: 'bludgeoning' },
		]);
	});

	it('does NOT read a bonus die count as a flat mod (2d6+1d4)', () => {
		expect(parseDamageParts('2d6+1d4 fire')).toEqual([
			{ pool: { 6: 2, 4: 1 }, mod: 0, type: 'fire' },
		]);
	});

	it('does NOT read a MULTI-DIGIT bonus die count as a flat mod (BUG-1: 2d6+10d4)', () => {
		expect(parseDamageParts('2d6+10d4 fire')).toEqual([
			{ pool: { 6: 2, 4: 10 }, mod: 0, type: 'fire' },
		]);
	});

	it('keeps a real flat mod alongside a bonus die (1d8+1d6+2)', () => {
		expect(parseDamageParts('1d8+1d6+2 radiant')).toEqual([
			{ pool: { 8: 1, 6: 1 }, mod: 2, type: 'radiant' },
		]);
	});

	it('splits a MULTI-TYPE weapon into one part per type (BUG-DMG-1)', () => {
		expect(parseDamageParts('1d6 slashing; 1d4 radiant')).toEqual([
			{ pool: { 6: 1 }, mod: 0, type: 'slashing' },
			{ pool: { 4: 1 }, mod: 0, type: 'radiant' },
		]);
	});

	it('carries what it could NOT read, and nothing when it read the whole segment', () => {
		expect(parseDamageParts('1d8 ++ slashing')[0]?.issues).toEqual(['++']);
		expect(parseDamageParts('1d8 +3 slashing')[0]).not.toHaveProperty('issues');
	});

	it('round-trips back to a display string via formatDamageParts', () => {
		expect(formatDamageParts(parseDamageParts('1d6 slashing; 1d4 radiant'))).toBe(
			'1d6 slashing + 1d4 radiant',
		);
		expect(formatDamageParts(parseDamageParts('1d8 +3 slashing'))).toBe('1d8 +3 slashing');
	});

	it('empty damage → no parts', () => {
		expect(parseDamageParts('')).toEqual([]);
	});

	it('a part with no dice says its number, a 0 included', () => {
		expect(formatDamageParts([{ pool: {}, mod: 0, type: 'bludgeoning' }])).toBe('0 bludgeoning');
		expect(formatDamageParts([{ pool: {}, mod: 2, type: 'bludgeoning' }])).toBe('2 bludgeoning');
	});
});

describe('dealsDamage — does an attack have damage worth rolling?', () => {
	it('dice count', () => {
		expect(dealsDamage([{ dice: { 8: 1 }, mod: 0, type: 'slashing' }])).toBe(true);
	});

	it('a FLAT-only part counts — Unarmed Strike is "1 + STR mod", no dice at all', () => {
		expect(dealsDamage([{ dice: {}, mod: 4, type: 'bludgeoning' }])).toBe(true);
	});

	it('the empty placeholder part a damage-less weapon falls back to does NOT', () => {
		expect(dealsDamage([{ dice: {}, mod: 0, type: '' }])).toBe(false);
	});

	it('any real part in the set is enough', () => {
		expect(
			dealsDamage([
				{ dice: {}, mod: 0, type: '' },
				{ dice: { 4: 1 }, mod: 0, type: 'radiant' },
			]),
		).toBe(true);
	});
});

describe('applyDamageSensitivity — resist / immune / vulnerable applied to damage (B20)', () => {
	const d = { resist: ['fire'], immune: ['poison'], vulnerable: ['cold'] };
	it('halves (round down) a resisted type', () => {
		expect(applyDamageSensitivity(9, 'fire', d)).toEqual({ final: 4, bucket: 'resist' });
	});
	it('zeroes an immune type', () => {
		expect(applyDamageSensitivity(20, 'poison', d)).toEqual({ final: 0, bucket: 'immune' });
	});
	it('doubles a vulnerable type', () => {
		expect(applyDamageSensitivity(7, 'cold', d)).toEqual({ final: 14, bucket: 'vulnerable' });
	});
	it('halves before doubling a type it both resists and is vulnerable to', () => {
		const both = { resist: ['fire'], immune: [], vulnerable: ['fire'] };
		expect(applyDamageSensitivity(7, 'fire', both).final).toBe(6);
	});
	it('leaves an untyped hit or an undefended type unchanged', () => {
		expect(applyDamageSensitivity(10, null, d)).toEqual({ final: 10, bucket: null });
		expect(applyDamageSensitivity(10, 'radiant', d)).toEqual({ final: 10, bucket: null });
	});
});

describe('standardActions — edition-aware terms (D5)', () => {
	it('2024 has Study + Utilize', () => {
		// the KEYS, not the words: a standard action is named by the catalog, so this guards which
		// actions an edition has rather than how they are spelled
		const keys = standardActions(null, '5.5e').map((a) => a.nameKey);
		expect(keys).toContain('combat.action.study');
		expect(keys).toContain('combat.action.utilize');
		expect(keys).not.toContain('combat.action.useAnObject');
	});
	it('2014 has no Study and uses "Use an Object" instead of Utilize', () => {
		const keys = standardActions(null, '5e').map((a) => a.nameKey);
		expect(keys).not.toContain('combat.action.study');
		expect(keys).not.toContain('combat.action.utilize');
		expect(keys).toContain('combat.action.useAnObject');
	});
});

/*
 * The amendment sentence on a roll's note. It is prose we write and then have to find again, so the
 * case that matters is a full lap of the cycle: each amendment must REPLACE the last one and leave
 * the provenance the roll already carried untouched. It used to leave a "· kept 19 over 7" fragment
 * behind on every lap, because the pattern could only eat as far as the next separator.
 */
describe('rollFormulaEntry (a CONTENT formula, and what it could not read)', () => {
	const rng = () => 0.5;

	it('rolls the part it understood and RECORDS what it ignored, as facts', () => {
		const entry = rollFormulaEntry('HP rolled', '2d6 ++ 3', rng);
		expect(entry.noteParts).toEqual([
			{ key: NOTE_KEY.formulaUnread, values: { fragments: { list: ['+'] } } },
		]);
		expect(entry.total).toBe(2 * 4 + 3);
	});

	it('leaves a clean formula noteless', () => {
		expect(rollFormulaEntry('HP rolled', '2d6 + 3', rng)).not.toHaveProperty('noteParts');
	});
});

describe('a roll survives the trip to disk with its provenance', () => {
	it('brings modParts back — a Bless +2 must still name itself after a reload', () => {
		const rolled = rollPool(
			{ 20: 1 },
			{ modParts: [{ amount: 2, source: 'Bless' }, { amount: 3 }], rng: () => 0.5 },
		);
		expect(rolled.mod).toBe(5);
		const onDisk = JSON.parse(JSON.stringify({ ...rolled, label: 'Athletics' })) as Parameters<
			typeof rehydrateLogEntry
		>[0];
		expect(rehydrateLogEntry(onDisk).modParts).toEqual([
			{ amount: 2, source: 'Bless' },
			{ amount: 3 },
		]);
	});
});

describe('actionRuns — the log as the actions it recorded', () => {
	const entry = (at: number, group?: string): RollLogEntry => ({
		label: 'Eldritch Blast',
		expr: '',
		dice: [],
		d20s: [],
		advantage: ADVANTAGE_MODE.neither,
		mod: 0,
		total: at,
		at,
		...(group ? { group } : {}),
	});

	it('gathers a volley into one run and leaves lone rolls alone', () => {
		const runs = actionRuns([entry(1), entry(2, 'g'), entry(3, 'g'), entry(4, 'g'), entry(5)]);
		expect(runs.map((r) => r.length)).toEqual([1, 3, 1]);
	});

	it('never joins two actions that happen to sit side by side', () => {
		expect(actionRuns([entry(1, 'a'), entry(2, 'b')]).map((r) => r.length)).toEqual([1, 1]);
	});
});

describe('amendments are facts, and exactly one place turns them into words', () => {
	/** A catalog that answers every key with it: what is asserted is WHICH sentence a fact asks for
	 *  and what goes into it, never the English, which is copy and will be rewritten. */
	const t = (key: string, o?: { values?: Record<string, string | number> }) =>
		`«${key.split('.').pop()}${o?.values ? `:${Object.values(o.values).join(',')}` : ''}»`;
	const d20 = (value: number): RolledDie => ({
		sides: 20,
		value,
		face: value,
		sign: 1,
		detail: `${value}`,
		role: DIE_ROLE.pool,
	});
	/** A roll that drew a pair, read at `advantage`. `made` is the mode it was MADE at, which is what
	 *  the entry carries and what an amendment measures against — not always `neither`. */
	const roll = (advantage: AdvantageMode): Rolled => ({
		total: 0,
		dice: [],
		d20s: [d20(7), d20(19)],
		advantage,
		mod: 0,
		expr: '',
	});
	const entry = (made: AdvantageMode, amendments?: RollAmendment[]) => ({
		advantage: made,
		...(amendments ? { amendments } : {}),
	});

	it('replaces the advantage amendment instead of stacking, lap after lap', () => {
		const made = ADVANTAGE_MODE.neither;
		const adv = amendedAdvantage(entry(made), roll(ADVANTAGE_MODE.advantage));
		expect(adv).toEqual([
			{ kind: AMENDMENT_KIND.advantage, from: made, to: ADVANTAGE_MODE.advantage },
		]);
		const dis = amendedAdvantage(entry(made, adv), roll(ADVANTAGE_MODE.disadvantage));
		expect(dis).toEqual([
			{ kind: AMENDMENT_KIND.advantage, from: made, to: ADVANTAGE_MODE.disadvantage },
		]);
		// back at the mode it was MADE at: the struck-through second d20 already says everything
		expect(amendedAdvantage(entry(made, dis), roll(made))).toEqual([]);
		// and round again — the list must not grow
		expect(amendedAdvantage(entry(made, dis), roll(ADVANTAGE_MODE.advantage))).toEqual(adv);
	});

	it('measures against the mode the roll was MADE at, not against neither', () => {
		// a roll made under Bless starts at advantage; clearing it IS the amendment
		const made = ADVANTAGE_MODE.advantage;
		const dis = amendedAdvantage(entry(made), roll(ADVANTAGE_MODE.disadvantage));
		expect(dis).toEqual([
			{ kind: AMENDMENT_KIND.advantage, from: made, to: ADVANTAGE_MODE.disadvantage },
		]);
		expect(amendedAdvantage(entry(made, dis), roll(ADVANTAGE_MODE.neither))).toEqual([
			{ kind: AMENDMENT_KIND.advantage, from: made, to: ADVANTAGE_MODE.neither },
		]);
		// and re-reading it the way it was made records nothing
		expect(amendedAdvantage(entry(made, dis), roll(made))).toEqual([]);
	});

	it('keeps an amendment of another kind while it replaces its own', () => {
		const reroll = {
			kind: AMENDMENT_KIND.damageReroll,
			source: 'Savage Attacker',
			from: 4,
			to: 9,
		} as const;
		expect(
			amendedAdvantage(entry(ADVANTAGE_MODE.neither, [reroll]), roll(ADVANTAGE_MODE.advantage)),
		).toEqual([
			reroll,
			{
				kind: AMENDMENT_KIND.advantage,
				from: ADVANTAGE_MODE.neither,
				to: ADVANTAGE_MODE.advantage,
			},
		]);
	});

	it('records nothing when no second die was ever rolled', () => {
		const single: Rolled = { ...roll(ADVANTAGE_MODE.neither), d20s: [d20(7)] };
		expect(amendedAdvantage(entry(ADVANTAGE_MODE.neither), single)).toEqual([]);
	});

	it('reads the dice off the ROLL when it puts an amendment into words', () => {
		const revised = roll(ADVANTAGE_MODE.advantage);
		expect(
			describeAmendments(revised, amendedAdvantage(entry(ADVANTAGE_MODE.neither), revised), t),
		).toEqual(['«advantage:advantage,19,7»']);
		expect(
			describeAmendments(
				revised,
				[{ kind: AMENDMENT_KIND.damageReroll, source: 'Savage Attacker', from: 4, to: 9 }],
				t,
			),
		).toEqual(['«damageReroll:Savage Attacker,9,4»']);
	});

	it('composes the card note from the player’s own words, then the app’s provenance, then the amendments', () => {
		const model = rollToastModel(
			{
				...roll(ADVANTAGE_MODE.advantage),
				label: 'Fire Bolt',
				note: 'for the bridge',
				noteParts: [{ key: NOTE_KEY.upcast, values: { base: '8d6', added: '1d6', slot: 4 } }],
				amendments: amendedAdvantage(entry(ADVANTAGE_MODE.neither), roll(ADVANTAGE_MODE.advantage)),
			},
			t,
		);
		expect(model.note).toBe('for the bridge · «upcast:8d6,1d6,4» · «advantage:advantage,19,7»');
	});

	it('strips a prose amendment written before amendments were structured, and nothing else', () => {
		expect(withoutLegacyAmendment('8d6 base · advantage after the roll (kept 19 over 7)')).toBe(
			'8d6 base',
		);
		expect(withoutLegacyAmendment('8d6 base')).toBe('8d6 base');
		expect(withoutLegacyAmendment(undefined)).toBe('');
	});
});
