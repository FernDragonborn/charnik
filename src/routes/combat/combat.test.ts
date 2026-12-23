/*
 * Behavioral tests for the Combat view-model, driving the real rune VM through stable boundaries
 * (set character + graph, call an action, read the derived). Guards the concentration + condition
 * fixes (CVM-bug1/2). Asserts behavior, not internal shape.
 */
import { makeTempContentRoot } from '../../test-support/fixtures';
import 'fake-indexeddb/auto'; // the VM's saveCharacterToStore hits IndexedDB (rest/level-up) — provide it
import { undoAct } from '#lib/play/undo.ts';
import { describe, it, expect, beforeEach, beforeAll, vi } from 'vitest';

/** What was toasted, in order. A notice is the deliverable for a few of these behaviours (a window
 *  opening, a resource restored), so the test has to be able to read what the player was told. */
const toasts: string[] = [];
vi.mock('#lib/toast/toast.ts', () => {
	const say = (message: string) => toasts.push(message);
	return {
		toast: Object.assign(say, { success: say, warning: say, error: say }),
		toastRollCard: () => {},
		toastFailure: () => {},
		sayIfFails: () => {},
	};
});
import { loadPacks } from '../../test-support/real-content';
import { type ContentGraph } from '#lib/content/loader.ts';
import { newCharacter, type Character, classRow, inventoryRow } from '#lib/character/schema.ts';
import type { ResourceOption } from '#lib/character/derive.ts';
import { AMENDMENT_KIND, spellRow } from '#lib/combat/helpers.ts';
import { PACT_SLOT_KEY } from '#lib/rules/spellcasting.ts';
import { DIE_ROLE } from '#lib/rules/dice.ts';
import { combat } from './combat-view-model.svelte';
import { LOG_KIND, isTurnAct } from '#lib/character/log-kind.ts';
import { logLineFor } from '#lib/character/log-repository.ts';
import { startI18n, locale, waitLocale } from '#lib/i18n/index.ts';
import { PanelLayout, PANEL_MOVE } from './panel-layout.svelte';
import { UNARMED_STRIKE_ID, attackNotes } from '#lib/combat/attacks.ts';
import { numberedAttackRollName } from '#lib/combat/attack-names.ts';

const S = 'SRD 5.2.1';

async function graphOf(): Promise<ContentGraph> {
	return makeTempContentRoot({
		'spells_srd.csv': [
			'id,systems,source,name_en,level,school,casting_time,range,duration,components,concentration,effects',
			`bless,5.5e,${S},Bless,1,enchantment,action,30 ft,"Concentration, up to 1 minute",V S M,true,flat_bonus:saves+1d4`,
			`shield_of_faith,5.5e,${S},Shield of Faith,1,abjuration,bonus,60 ft,"Concentration, up to 10 minutes",V S M,true,flat_bonus:ac+2`,
			`fire_bolt,5.5e,${S},Fire Bolt,0,evocation,action,120 ft,instant,V S,false,`,
			// a token-less CONCENTRATION control spell (Model C: must still get a timed carrier)
			`hold_person,5.5e,${S},Hold Person,2,enchantment,action,60 ft,"Concentration, up to 1 minute",V S M,true,`,
		].join('\n'),
		'conditions_srd.csv': [
			'id,systems,source,name_en,max_level',
			`prone,5.5e,${S},Prone,`,
			`grappled,5e,${S},Grappled,`, // a DIFFERENT edition — must NOT appear for a 5.5e character
			`exhaustion,5.5e,${S},Exhaustion,6`, // the leveled one — its max_level is the lethal rung
		].join('\n'),
		// the OTHER kind of the merged state type, so the "+" list can be asserted as one list
		'effects_srd.csv': [
			'id,systems,source,name_en,valence,duration_rounds,effects',
			`half_cover,5.5e,${S},Half Cover,helpful,,flat_bonus:ac+2`,
		].join('\n'),
		'items_srd.csv': [
			'id,systems,source,name_en,category,tags,damage',
			`dagger,5.5e,${S},Dagger,weapon,"simple, melee, finesse",1d4 piercing`,
		].join('\n'),
	});
}

/** The log's THROWS — what an action rolled, without the lines that say what followed from it. */
const rolls = () => combat.journal.log.filter((e) => !e.kind);

const noModifiers = { shiftKey: false } as unknown as Event;
/** A Shift-click: what `wantsTray` reads to open the roll tray instead of rolling instantly. */
const wantsTray = { shiftKey: true } as unknown as Event;

// the cast layer composes its roll NAMES and its upcast preview through the catalog, so a node test
// with no locale would see keys instead of the composition it is asserting on
// The roll log is a rolling window of the last hundred lines, and the VM is one shared instance:
// a test that counts what it added must start from an empty log, or the window drops the lines it
// is counting.
beforeEach(() => {
	combat.journal.log = [];
});

beforeAll(async () => {
	await startI18n('en');
	void locale.set('en');
	await waitLocale();
});

describe('CombatVM · concentration (CVM-bug1)', () => {
	let graph: ContentGraph;
	let character: Character;
	beforeEach(async () => {
		graph = await graphOf();
		character = newCharacter('valen', 'Valen', '5.5e');
		character.play.hp.current = 10; // on their feet: at 0 hit points nothing is concentrated on
		combat.graph = graph;
		combat.character = character;
	});

	it('reads play.concentration and resolves it to the spell name (not a label containing "bless")', () => {
		expect(combat.conc).toBeNull();
		character.play.concentration = `spell:${S}:bless`;
		expect(combat.conc?.label).toBe('Bless');
	});

	it('casting a concentration spell sets it as the active concentration', () => {
		combat.cast(spellRow(graph, `spell:${S}:bless`, 'on')!, noModifiers);
		expect(character.play.concentration).toBe(`spell:${S}:bless`);
		expect(combat.conc?.label).toBe('Bless');
	});

	it('the log keeps what a cast began and what ending it by hand took away (LOG-EVENTS)', () => {
		combat.cast(spellRow(graph, `spell:${S}:bless`, 'on')!, noModifiers);
		const begun = combat.journal.log.find((e) => e.kind === LOG_KIND.concentration);
		expect(begun).toMatchObject({
			labelKey: 'combat.log.concentrationBegun',
			labelValues: { spell: 'Bless' },
		});
		// what followed from one action is one run, which is what the log draws as one bracket
		const effectOn = combat.journal.log.find((e) => e.labelKey === 'combat.log.effectOn');
		expect(effectOn?.group).toBeTruthy();
		expect(effectOn?.group).toBe(begun?.group);

		combat.endConcentrationByHand();
		expect(combat.journal.log[0]).toMatchObject({
			kind: LOG_KIND.concentration,
			labelKey: 'combat.log.concentrationEnded',
		});
		// and the kind is part of the stored line, so a reload reads the same log
		expect(logLineFor(combat.journal.log[0]!).kind).toBe(LOG_KIND.concentration);
		// the always-visible strip still shows the cast, not the line that came after it
		const lastAct = combat.journal.log.find((e) => isTurnAct(e.kind ?? LOG_KIND.roll));
		expect(lastAct?.labelKey).toBe('combat.log.cast');
	});

	it('casting a non-concentration spell leaves concentration untouched', () => {
		character.play.concentration = `spell:${S}:bless`;
		combat.cast(spellRow(graph, `spell:${S}:fire_bolt`, 'on')!, noModifiers);
		expect(character.play.concentration).toBe(`spell:${S}:bless`);
	});

	it('clearConcentration stops concentrating', () => {
		character.play.concentration = `spell:${S}:bless`;
		combat.clearConcentration();
		expect(character.play.concentration).toBeNull();
	});
});

describe('CombatVM · casting applies the spell effect (EFX-2)', () => {
	let graph: ContentGraph;
	let character: Character;
	beforeEach(async () => {
		graph = await graphOf();
		character = newCharacter('valen', 'Valen', '5.5e');
		character.play.hp.current = 10; // on their feet: at 0 hit points nothing is concentrated on
		combat.graph = graph;
		combat.character = character;
	});
	const blessEffect = () => character.play.effects.find((e) => e.source === `spell:${S}:bless`);

	it("casting adds the spell's tokens as a runtime effect with the parsed duration", () => {
		combat.cast(spellRow(graph, `spell:${S}:bless`, 'on')!, noModifiers);
		const eff = blessEffect();
		expect(eff?.label).toBe('Bless');
		expect(eff?.effects).toEqual(['flat_bonus:saves+1d4']);
		expect(eff?.durationRounds).toBe(10); // "up to 1 minute"
	});

	it('a NON-concentration spell with no tokens applies nothing', () => {
		combat.cast(spellRow(graph, `spell:${S}:fire_bolt`, 'on')!, noModifiers);
		expect(character.play.effects).toEqual([]);
	});

	it('a token-less CONCENTRATION spell still gets a timed carrier (Model C — CONCENTRATION-PLAN)', () => {
		combat.cast(spellRow(graph, `spell:${S}:hold_person`, 'on')!, noModifiers);
		const carrier = character.play.effects.find((e) => e.source === `spell:${S}:hold_person`);
		expect(carrier).toBeTruthy();
		expect(carrier?.effects).toEqual([]); // no tokens — just the concentration timer
		expect(carrier?.durationRounds).toBe(10); // "up to 1 minute" = 10 rounds
		expect(character.play.concentration).toBe(`spell:${S}:hold_person`);
	});

	it('the token-less carrier expiring ENDS concentration (the timer fix, Model C)', () => {
		character.play.round = 0;
		combat.cast(spellRow(graph, `spell:${S}:hold_person`, 'on')!, noModifiers);
		expect(character.play.concentration).toBe(`spell:${S}:hold_person`);
		combat.economy.advanceTime(10); // 1 minute → the carrier times out
		expect(character.play.effects).toEqual([]); // carrier gone
		expect(character.play.concentration).toBeNull(); // …and concentration ended with it
	});

	it('re-casting refreshes instead of stacking a duplicate', () => {
		combat.cast(spellRow(graph, `spell:${S}:bless`, 'on')!, noModifiers);
		combat.cast(spellRow(graph, `spell:${S}:bless`, 'on')!, noModifiers);
		expect(character.play.effects.filter((e) => e.source === `spell:${S}:bless`).length).toBe(1);
	});

	it("replacing concentration removes the prior spell's effect; clearing removes the current one", () => {
		combat.cast(spellRow(graph, `spell:${S}:bless`, 'on')!, noModifiers);
		combat.cast(spellRow(graph, `spell:${S}:shield_of_faith`, 'on')!, noModifiers);
		expect(blessEffect()).toBeUndefined(); // Bless dropped with its concentration
		expect(character.play.concentration).toBe(`spell:${S}:shield_of_faith`);
		expect(character.play.effects.some((e) => e.label === 'Shield of Faith')).toBe(true);
		combat.clearConcentration();
		expect(character.play.effects).toEqual([]);
	});
});

describe('CombatVM · concentration ends on 0 HP / damage reminder (CONCENTRATION-PLAN §7/§6)', () => {
	let graph: ContentGraph;
	let character: Character;
	beforeEach(async () => {
		graph = await graphOf();
		character = newCharacter('valen', 'Valen', '5.5e');
		character.play.hp.current = 10; // on their feet: at 0 hit points nothing is concentrated on
		combat.graph = graph;
		combat.character = character;
		combat.hp.owedConcentrationSaves = []; // reset the singleton's transient UI between tests
	});

	it('dropping to 0 HP ends concentration (endConcentrationIfBroken, §7)', () => {
		combat.cast(spellRow(graph, `spell:${S}:bless`, 'on')!, noModifiers);
		expect(character.play.concentration).toBe(`spell:${S}:bless`);
		character.play.hp.current = 0;
		combat.endConcentrationIfBroken();
		expect(character.play.concentration).toBeNull();
		expect(character.play.effects).toEqual([]); // the carrier goes down with it
	});

	it('surviving damage leaves a save owed (DC max(10,½dmg)) and does NOT auto-drop', () => {
		character.play.hp = { current: 20, max: 20, temp: 0 };
		combat.cast(spellRow(graph, `spell:${S}:bless`, 'on')!, noModifiers);
		combat.hpAmount = 6;
		combat.damage();
		expect(character.play.hp.current).toBe(14);
		// 6 dmg → DC max(10, 3) = 10, owed for THIS spell
		expect(combat.hp.owedConcentrationSaves).toEqual([
			{ dc: 10, damage: 6, spell: `spell:${S}:bless` },
		]);
		expect(character.play.concentration).toBe(`spell:${S}:bless`); // never auto-dropped
	});

	it('DC is ⌊dmg/2⌋ over 21, capped at 30 in 2024 (RAW)', () => {
		character.play.hp = { current: 100, max: 100, temp: 0 };
		combat.cast(spellRow(graph, `spell:${S}:bless`, 'on')!, noModifiers);
		combat.hpAmount = 70; // ⌊70/2⌋ = 35 → capped to 30
		combat.damage();
		expect(combat.hp.owedConcentrationSaves[0]?.dc).toBe(30);
	});

	it('nothing is owed when not concentrating', () => {
		character.play.hp = { current: 20, max: 20, temp: 0 };
		combat.hpAmount = 6;
		combat.damage();
		expect(combat.hp.owedConcentrationSaves).toEqual([]);
	});

	it('rolling the save always resolves the check, and a miss ends the spell', () => {
		character.play.hp = { current: 20, max: 20, temp: 0 };
		combat.cast(spellRow(graph, `spell:${S}:bless`, 'on')!, noModifiers);
		combat.hpAmount = 6;
		combat.damage();
		combat.rollConcentrationSave();
		// the check is answered either way — never left as a still-unrolled {dc}
		expect(combat.hp.owedConcentrationSaves).toEqual([]);
		// held or ended, and nothing in between: a failed save has no "confirm" step, it IS the end
		const held = character.play.concentration === `spell:${S}:bless`;
		expect(held || character.play.concentration === null).toBe(true);
	});

	it('the chip rolls with nothing owed — the table asking for a check the app never saw', () => {
		character.play.hp = { current: 20, max: 20, temp: 0 };
		combat.cast(spellRow(graph, `spell:${S}:bless`, 'on')!, noModifiers);
		expect(combat.hp.owedConcentrationSaves).toEqual([]); // no damage taken
		const before = rolls().length;
		combat.rollConcentrationSave();
		expect(rolls().length).toBe(before + 1); // it rolled, against the DC 10 floor
	});

	it('rolling with no concentration at all does nothing', () => {
		character.play.concentration = null;
		const before = combat.journal.log.length;
		combat.rollConcentrationSave();
		expect(combat.journal.log.length).toBe(before);
	});

	it('an owed save does not outlive the concentration it was owed for', () => {
		character.play.hp = { current: 30, max: 30, temp: 0 };
		combat.cast(spellRow(graph, `spell:${S}:bless`, 'on')!, noModifiers);
		combat.hpAmount = 20;
		combat.damage();
		expect(combat.hp.owedConcentrationSaves).toHaveLength(1);
		// the next concentration spell REPLACES the first; the save owed for Bless is not owed for it
		combat.cast(spellRow(graph, `spell:${S}:hold_person`, 'on')!, noModifiers);
		expect(character.play.concentration).toBe(`spell:${S}:hold_person`);
		combat.syncPendingConcentration();
		expect(combat.hp.owedConcentrationSaves).toEqual([]);
		// …and the same for a long rest, which ends concentration and knows nothing of what is owed
		character.play.hp.current = 30;
		combat.hpAmount = 10;
		combat.damage();
		expect(combat.hp.owedConcentrationSaves).toHaveLength(1);
		combat.resources.rest('long');
		combat.syncPendingConcentration();
		expect(combat.hp.owedConcentrationSaves).toEqual([]);
	});

	/* a rest had no way back. Its log line now carries what it moved, and the
	 * Undo its toast offers applies that in reverse. */
	it('a long rest leaves what it moved on its log line, and taking it back restores the sheet', () => {
		character.play.hp = { current: 7, max: 30, temp: 0 };
		combat.resources.rest('long');
		expect(character.play.hp.current).toBe(30);
		const line = combat.journal.log.find((entry) => entry.delta);
		expect(line?.delta?.map((step) => step.path.join('.'))).toContain('play.hp.current');

		expect(combat.outcomes.act((c) => undoAct(c, { delta: line?.delta ?? [] }))).toBe(true);
		expect(character.play.hp.current).toBe(7);
		// a second Undo finds the state moved on, and refuses
		expect(combat.outcomes.act((c) => undoAct(c, { delta: line?.delta ?? [] }))).toBe(false);
	});

	it('waving an owed save off KEEPS concentration, and a new hit owes a new one', () => {
		// rolling can end the spell, so the reminder is ALSO dismissable WITHOUT rolling — else
		// waving it off is a coin flip on a spell.
		character.play.hp = { current: 20, max: 20, temp: 0 };
		combat.cast(spellRow(graph, `spell:${S}:bless`, 'on')!, noModifiers);
		combat.hpAmount = 6;
		combat.damage();
		combat.dismissConcentrationSave();
		expect(combat.hp.owedConcentrationSaves).toEqual([]); // waved off
		expect(character.play.concentration).toBe(`spell:${S}:bless`); // STILL concentrating
		combat.damage(); // a new hit
		expect(combat.hp.owedConcentrationSaves).toHaveLength(1);
	});
});

/** A caster graph (wizard with a full slot table) + a level-1 damage spell that upcasts, so an
 *  end-to-end cast folds the structured `upcast` delta into the rolled dice (UPCAST slice 1). */
async function casterGraphOf(): Promise<ContentGraph> {
	return makeTempContentRoot({
		'classes_srd.csv': [
			'id,systems,source,name_en,hit_die,saves,caster,spell_ability',
			`wizard,5.5e,${S},Wizard,d6,"int,wis",full,int`,
		].join('\n'),
		'spell_slots_srd.csv': [
			'id,systems,source,kind,level,slot_1,slot_2,slot_3,slot_4,slot_5,slot_6,slot_7,slot_8,slot_9',
			`full_5,5.5e,${S},full,5,4,3,2,0,0,0,0,0,0`,
		].join('\n'),
		// two weapons, so a magic-weapon buff has a choice to ask about
		'items_srd.csv': [
			'id,systems,source,name_en,effects,category,tags,damage',
			`dagger,5.5e,${S},Dagger,,weapon,"simple, melee",1d4 piercing`,
			`quarterstaff,5.5e,${S},Quarterstaff,,weapon,"simple, melee",1d6 bludgeoning`,
		].join('\n'),
		'spells_srd.csv': [
			'id,systems,source,name_en,level,school,casting_time,range,duration,components,concentration,resolution,save_ability,damage,upcast,effects,heal_modifier',
			// level-1 save-damage spell: base 3d8, +1d8 per slot above 1st
			`chromatic_orb,5.5e,${S},Chromatic Orb,1,evocation,action,90 ft,Instantaneous,V S M,false,save,dex,3d8 fire,damage:per_slot(1d8)`,
			// level-1 healing spell: base 1d8 + spellcasting mod, +1d8 per slot above 1st
			`cure_wounds,5.5e,${S},Cure Wounds,1,evocation,action,Touch,Instantaneous,V S,false,auto,,1d8,heal:per_slot(1d8),,spellcasting`,
			// a healing spell whose row states no modifier (5.5e Prayer of Healing): its dice alone
			`prayer,5.5e,${S},Prayer,2,abjuration,10 minutes,30 ft,Instantaneous,V,false,auto,,2d8,heal:per_slot(1d8),,`,
			// a spell whose upcast formula is broken → must degrade (base only), never wrong dice
			`bad_bolt,5.5e,${S},Bad Bolt,1,evocation,action,120 ft,Instantaneous,V S,false,save,dex,2d6 fire,damage:per_slot(`,
			// a token-less concentration spell whose DURATION upcasts (absolute rounds) — Hunter's Mark-style
			`entangle,5.5e,${S},Entangle,1,conjuration,action,90 ft,"Concentration, up to 1 minute",V S,true,save,str,,"duration:step(slot, 1->10, 3->30)"`,
			// a duration ladder that starts ABOVE the spell's own level (Dominate Beast): below its first
			// rung the step is 0, which means "keep the base", never a zero-length duration
			`dominate,5.5e,${S},Dominate,4,enchantment,action,60 ft,"Concentration, up to 1 minute",V S,true,save,wis,,"duration:step(slot, 5->100, 7->4800)"`,
			// a duration that ends permanent at the top slot (Geas)
			`geas,5.5e,${S},Geas,5,enchantment,1 minute,60 ft,30 days,V,false,save,wis,,"duration:step(slot, 7->5256000, 9->inf)"`,
			// a MULTI-TYPE attack spell (Ice Knife): 1d10 piercing base + 2d6 cold base; upcast scales ONLY
			// the cold sub-slot (item 2) — the delta must route to the cold part, not a typeless pool
			`ice_knife,5.5e,${S},Ice Knife,1,conjuration,action,60 ft,Instantaneous,S M,false,attack,,1d10 piercing; 2d6 cold,damage:cold:per_slot(1d6)`,
			// a FLAT heal (Heal-style): 70 hit points, +10 per slot, NO dice → no spellcasting mod (item 6)
			`flat_heal,5.5e,${S},Flat Heal,1,evocation,action,Touch,Instantaneous,V S,false,auto,,70,heal:per_slot(10),`,
			// a COUNT spell (Scorching Ray-style): its ray count scales as an absolute total (items 1/8)
			`scorch,5.5e,${S},Scorch,2,evocation,action,120 ft,Instantaneous,V S,false,attack,,2d6 fire,count:slot+1,`,
			// a count a pack typo makes a hundred million (audit-dec-18 M5)
			`flood,5.5e,${S},Flood,2,evocation,action,120 ft,Instantaneous,V S,false,attack,,2d6 fire,count:100000000,`,
			// a COUNT cantrip (Eldritch Blast): scales BEAMS not die size → must not die-multiply (item 9)
			`blast,5.5e,${S},Blast,0,evocation,action,120 ft,Instantaneous,V S,false,attack,,1d10 force,"count:step(level, 1->1, 5->2, 11->3, 17->4)",`,
			// a DIE-scaling cantrip (Fire Bolt): its die DOES multiply at 5/11/17 (unchanged, item 9)
			`fbolt,5.5e,${S},FBolt,0,evocation,action,120 ft,Instantaneous,V S,false,attack,,1d10 fire,,`,
			// an hp_max spell (Aid): base +5 hp_max token, upcast adds +5 per slot as ANOTHER fold token (item 3)
			`aid,5.5e,${S},Aid,2,abjuration,action,30 ft,8 hours,V S M,false,none,,,hp_max:per_slot(5),flat_bonus:hp_max+5`,
			// a temp-HP spell (False Life): rolls its dice + upcast delta, NEVER adds the spellcasting mod (item 3)
			`false_life,5.5e,${S},False Life,1,necromancy,action,Self,1 hour,V S M,false,temp,,1d4 +4,temp_hp:per_slot(5),`,
			// a magic-weapon buff (Magic Weapon): an `enhancement` upcast is the WHOLE +n bonus by slot (item 7),
			// spawned as weapon-scoped attack+damage effect tokens (base +1 at slot 2, +2 at 4, +3 at 6)
			`magic_weapon,5.5e,${S},Magic Weapon,2,transmutation,bonus,Touch,"Concentration, up to 1 hour",V S,true,none,,,"enhancement:step(slot, 2->1, 4->2, 6->3)",`,
		].join('\n'),
	});
}

describe('CombatVM · structured upcast folds into the cast roll (UPCAST slice 1)', () => {
	let graph: ContentGraph;
	let character: Character;
	/** Number of `dN(` dice of a given size in the newest roll-log entry's expr. */
	const diceOf = (sides: number) =>
		(combat.journal.log[0]?.expr.match(new RegExp(`d${sides}\\(`, 'g')) ?? []).length;

	beforeEach(async () => {
		graph = await casterGraphOf();
		character = newCharacter('mage', 'Mage', '5.5e');
		character.play.hp.current = 10; // on their feet: at 0 hit points nothing is concentrated on
		character.build.abilities = { str: 10, dex: 10, con: 10, int: 16, wis: 16, cha: 10 };
		character.build.classes = [classRow({ class: `class:${S}:wizard`, level: 5 })];
		combat.graph = graph;
		combat.character = character;
	});

	it('at the base slot the delta is 0 (Chromatic Orb rolls its base 3d8)', () => {
		combat.cast(spellRow(graph, `spell:${S}:chromatic_orb`, 'on')!, noModifiers);
		expect(character.play.spellSlotsSpent['1']).toBe(1); // spent the level-1 slot
		expect(diceOf(8)).toBe(3);
	});

	it('auto-upcast (level-1 slots exhausted → cast from level 2) adds +1d8 → 4d8', () => {
		character.play.spellSlotsSpent = { '1': 4 }; // no level-1 slots left
		combat.cast(spellRow(graph, `spell:${S}:chromatic_orb`, 'on')!, noModifiers);
		expect(character.play.spellSlotsSpent['2']).toBe(1); // spilled up to a level-2 slot
		expect(diceOf(8)).toBe(4); // 3d8 base + 1d8 upcast
	});

	it('upcast still scales with auto-calc OFF — it is a spell mechanic, not an effect layer (N6 revised)', () => {
		character.play.autoCalc = false; // manual mode: effect modifiers off, but spell mechanics stay
		character.play.spellSlotsSpent = { '1': 4 }; // spill to a level-2 slot
		combat.cast(spellRow(graph, `spell:${S}:chromatic_orb`, 'on')!, noModifiers);
		expect(diceOf(8)).toBe(4); // 3d8 base + 1d8 upcast — dice still boosted in manual mode
	});

	it('a healing upcast folds base + delta + spellcasting mod (int +3) at slot 2', () => {
		character.play.spellSlotsSpent = { '1': 4 };
		combat.cast(spellRow(graph, `spell:${S}:cure_wounds`, 'on')!, noModifiers);
		expect(diceOf(8)).toBe(2); // 1d8 base + 1d8 upcast
		expect(combat.journal.log[0]?.expr).toContain('+3'); // spellcasting mod still added
	});

	it('a healing spell whose row states no modifier heals by its dice alone (5.5e Prayer of Healing)', () => {
		combat.cast(spellRow(graph, `spell:${S}:prayer`, 'on')!, noModifiers);
		expect(diceOf(8)).toBe(2);
		expect(combat.journal.log[0]?.expr).not.toContain('+3');
	});

	it('a heal that reads the slot (Disciple of Life) is read at the slot cast from', () => {
		character.play.spellSlotsSpent = { '1': 4 };
		character.play.effects = [
			{
				iid: 'dol',
				label: 'Disciple of Life',
				effects: ['flat_bonus:heal.spell+if(slot>=1,2+slot,0)'],
				positive: true,
			},
		];
		combat.cast(spellRow(graph, `spell:${S}:cure_wounds`, 'on')!, noModifiers);
		// slot 2: the spellcasting mod (+3) and 2 + 2
		expect(combat.journal.log[0]?.expr).toMatch(/ \+7$/);
	});

	it('a broken upcast formula degrades to base dice, never silently-wrong dice (H11)', () => {
		character.play.spellSlotsSpent = { '1': 4 };
		combat.cast(spellRow(graph, `spell:${S}:bad_bolt`, 'on')!, noModifiers);
		expect(diceOf(6)).toBe(2); // base 2d6 only — the broken delta is dropped
	});

	it('a duration upcast sets the concentration carrier timer (absolute rounds) at the cast slot', () => {
		const cast = (spent: Record<string, number>) => {
			character.play.spellSlotsSpent = { ...spent };
			combat.cast(spellRow(graph, `spell:${S}:entangle`, 'on')!, noModifiers);
			return character.play.effects.find((e) => e.source === `spell:${S}:entangle`);
		};
		expect(cast({})?.durationRounds).toBe(10); // base slot 1 → step(1,…) = 10
		expect(cast({ '1': 4, '2': 3 })?.durationRounds).toBe(30); // spills to slot 3 → step(3,…) = 30
	});

	/** The typed damage part of a given type in the newest roll's damage lines, or undefined. */
	const dmgPartOf = (type: string) => combat.journal.log[0]?.damage?.find((p) => p.type === type);
	/** Count of `dN(` dice in a specific damage-part's expr (the multi-type breakdown). */
	const partDiceOf = (type: string, sides: number) =>
		(dmgPartOf(type)?.expr.match(new RegExp(`d${sides}\\(`, 'g')) ?? []).length;

	it('Ice Knife: the cold upcast delta routes to the COLD part, piercing untouched (item 2)', () => {
		// at slot 2 the cold sub-slot gains +1d6 → 3d6 cold; piercing stays 1d10 base
		character.play.spellSlotsSpent = { '1': 4 };
		combat.cast(spellRow(graph, `spell:${S}:ice_knife`, 'on')!, noModifiers);
		expect(partDiceOf('piercing', 10)).toBe(1); // piercing 1d10 base — its own damage part, unscaled
		expect(partDiceOf('cold', 6)).toBe(3); // 2d6 base + 1d6 upcast, ONLY on the cold part
	});

	it('Ice Knife at the base slot keeps both types unscaled (no phantom empty part)', () => {
		combat.cast(spellRow(graph, `spell:${S}:ice_knife`, 'on')!, noModifiers);
		expect(partDiceOf('cold', 6)).toBe(2); // base 2d6 cold, no delta
		expect((combat.journal.log[0]?.damage ?? []).map((p) => p.type).sort()).toEqual([
			'cold',
			'piercing',
		]);
	});

	it('a FLAT heal (Heal 70) applies its base + upcast delta with NO spellcasting mod (item 6)', () => {
		character.play.spellSlotsSpent = { '1': 4 }; // spill to a level-2 slot → +10
		combat.cast(spellRow(graph, `spell:${S}:flat_heal`, 'on')!, noModifiers);
		expect(combat.journal.log[0]?.total).toBe(80); // 70 base + 10 upcast, NOT + int mod
	});

	it('a flat heal at the base slot heals exactly its flat value (70)', () => {
		combat.cast(spellRow(graph, `spell:${S}:flat_heal`, 'on')!, noModifiers);
		expect(combat.journal.log[0]?.total).toBe(70);
	});

	it('Aid: the hp_max upcast adds ANOTHER fold token to the carrier per slot above base (item 3)', () => {
		const carrier = () => character.play.effects.find((ef) => ef.source === `spell:${S}:aid`);
		combat.cast(spellRow(graph, `spell:${S}:aid`, 'on')!, noModifiers); // base slot 2 → no delta
		expect(carrier()?.effects).toEqual(['flat_bonus:hp_max+5']);
		character.play.spellSlotsSpent = { '2': 3 }; // level-2 gone → spill to slot 3 → +5 delta
		combat.cast(spellRow(graph, `spell:${S}:aid`, 'on')!, noModifiers);
		expect(carrier()?.effects).toEqual(['flat_bonus:hp_max+5', 'flat_bonus:hp_max+5']);
	});

	it('Aid: what the slot bought reaches the sheet, not only the carrier', () => {
		// the carrier names its SPELL as the source, and the derive used to read that row's tokens
		// instead of the carrier's — so the upcast +5 sat in the carrier and folded nowhere
		const before = combat.sheet?.maxHp.value ?? 0;
		character.play.spellSlotsSpent = { '2': 3 }; // spill to slot 3 → +5 base, +5 upcast
		combat.cast(spellRow(graph, `spell:${S}:aid`, 'on')!, noModifiers);
		expect((combat.sheet?.maxHp.value ?? 0) - before).toBe(10);
	});

	it('False Life: temp HP rolls its dice + upcast delta, NO spellcasting mod (item 3)', () => {
		combat.cast(spellRow(graph, `spell:${S}:false_life`, 'on')!, noModifiers); // base slot 1
		expect(combat.journal.log[0]?.label).toContain('temp HP');
		expect(combat.journal.log[0]?.labelKey).toBe('combat.log.spell.tempHp');
		expect(combat.journal.log[0]?.expr).toContain('+4'); // 1d4 + 4 base, int mod NOT added
		character.play.spellSlotsSpent = { '1': 4 }; // spill to slot 2 → +5 delta
		combat.cast(spellRow(graph, `spell:${S}:false_life`, 'on')!, noModifiers);
		expect(combat.journal.log[0]?.expr).toContain('+9'); // 4 base + 5 upcast
	});

	const magicWeaponCarrier = () =>
		character.play.effects.find((ef) => ef.source === `spell:${S}:magic_weapon`);
	const carry = (...ids: string[]) =>
		(character.build.inventory = ids.map((id) =>
			inventoryRow({
				item: `item:${S}:${id}`,
				qty: 1,
				equipped: true,
				attuned: false,
			}),
		));

	it('Magic Weapon: one weapon is the one touched, and only it takes the bonus', () => {
		carry('dagger');
		combat.cast(spellRow(graph, `spell:${S}:magic_weapon`, 'on')!, noModifiers); // base slot 2 → +1
		expect(magicWeaponCarrier()?.effects).toEqual([
			'flat_bonus:attack.dagger+1',
			'flat_bonus:damage.dagger+1',
		]);
	});

	it('Magic Weapon: with two weapons it asks which, and spends nothing until answered', () => {
		carry('dagger', 'quarterstaff');
		combat.cast(spellRow(graph, `spell:${S}:magic_weapon`, 'on')!, noModifiers);
		expect(combat.casting.enchanting?.r.id).toBe('magic_weapon');
		expect(combat.casting.enchantableWeapons.map((a) => a.id)).toEqual(['dagger', 'quarterstaff']);
		expect(character.play.spellSlotsSpent['2'] ?? 0).toBe(0); // asked BEFORE paying
		combat.casting.enchantWith('quarterstaff', noModifiers);
		expect(character.play.spellSlotsSpent['2']).toBe(1);
		expect(magicWeaponCarrier()?.effects).toEqual([
			'flat_bonus:attack.quarterstaff+1',
			'flat_bonus:damage.quarterstaff+1',
		]);
		const staff = combat.attacks.find((a) => a.id === 'quarterstaff');
		const dagger = combat.attacks.find((a) => a.id === 'dagger');
		expect((staff?.toHit ?? 0) - (dagger?.toHit ?? 0)).toBe(1); // the untouched weapon stays mundane
	});

	it('Magic Weapon: with no weapon it still casts, says so, and grants nothing', () => {
		carry();
		combat.cast(spellRow(graph, `spell:${S}:magic_weapon`, 'on')!, noModifiers);
		expect(character.play.spellSlotsSpent['2']).toBe(1);
		expect(magicWeaponCarrier()?.effects).toEqual([]); // the concentration carrier, no bonus
	});

	it('Magic Weapon: the enhancement step scales +1/+2/+3 by slot (item 7)', () => {
		const r = spellRow(graph, `spell:${S}:magic_weapon`, 'on')!;
		// castPreview evaluates the enhancement at an explicit slot (no real slot needed) — the same value
		// the cast layer feeds enhancementTokens, so this covers the +2/+3 tiers the level-5 slot table can't reach
		expect(combat.castPreview(r, 2)).toContain('+1 attack & damage'); // absolute: base slot 2 → +1
		expect(combat.castPreview(r, 4)).toContain('+2 attack & damage'); // slot 4 → +2
		expect(combat.castPreview(r, 6)).toContain('+3 attack & damage'); // slot 6 → +3
	});

	it('an upcast damage roll records a base+delta provenance note; a base-slot cast records none (item 4)', () => {
		character.play.spellSlotsSpent = { '1': 4 }; // spill to slot 2 → +1d8 delta
		combat.cast(spellRow(graph, `spell:${S}:chromatic_orb`, 'on')!, noModifiers);
		// FACTS, not a sentence: the record keeps what was added and out of which slot (untyped delta
		// merges into the fire pool), and `rollToastModel` is the one place that turns it into words
		expect(combat.journal.log[0]?.noteParts?.[0]).toEqual({
			key: 'roller.note.upcast',
			values: { base: '3d8 fire', added: '1d8', slot: 2 },
		});
		combat.cast(spellRow(graph, `spell:${S}:chromatic_orb`, 'on')!, noModifiers); // still a level-2 slot → +1d8
		const again = combat.journal.log[0]?.noteParts?.[0];
		expect(typeof again === 'object' && again.values?.slot).toBe(2);
		character.play.spellSlotsSpent = {}; // a base-slot cast has no upcast → no provenance note
		combat.cast(spellRow(graph, `spell:${S}:chromatic_orb`, 'on')!, noModifiers);
		expect(combat.journal.log[0]?.noteParts).toBeUndefined();
	});

	it('SCOPED-BONUS: a bonus naming ONE spell reaches that spell and no other', () => {
		// what Agonizing Blast needs and L1 could not say: +N on this spell's damage, nothing else's
		character.play.effects = [
			{
				iid: 'agonizing',
				label: 'Agonizing Orb',
				effects: [`flat_bonus:damage.chromatic_orb+3`],
				positive: true,
			},
		];
		combat.cast(spellRow(graph, `spell:${S}:chromatic_orb`, 'on')!, noModifiers);
		expect(combat.journal.log[0]?.expr).toContain('+3');
		combat.cast(spellRow(graph, `spell:${S}:ice_knife`, 'on')!, noModifiers);
		expect(combat.journal.log[0]?.expr ?? '').not.toContain('+3');
		expect(dmgPartOf('cold')?.expr ?? '').not.toContain('+3');
	});

	it('castPreview: a damage upcast shows the extra dice at a slot, nothing at base (items 1/8)', () => {
		const r = spellRow(graph, `spell:${S}:chromatic_orb`, 'on')!;
		expect(combat.castPreview(r, 1)).toBe(''); // base slot → no upcast
		expect(combat.castPreview(r, 3)).toContain('+2d8'); // 2 slots up → +2d8
	});

	it('upcastLadder: one line per slot that adds something, base slot omitted', () => {
		const r = spellRow(graph, `spell:${S}:chromatic_orb`, 'on')!;
		// the caller's own lookup, said back as key + values so the assertion reads the FACTS
		const say = (key: string, o?: { values?: Record<string, string | number> }) =>
			`${key}|${o?.values?.slot}|${o?.values?.preview}`;
		const lines = combat.upcastLadder(r, say).split('\n');
		expect(lines[0]).toBe('roller.note.upcastPreview|2|+1d8'); // slot 1 adds nothing → not a rung
		expect(lines.at(-1)).toBe(
			`roller.note.upcastPreview|${combat.castableSlots(r).at(-1)}|+${(combat.castableSlots(r).at(-1) ?? 0) - 1}d8`,
		);
	});

	it('a count past what one action fires is held to the attack cap (audit-dec-18 M5)', () => {
		const r = spellRow(graph, `spell:${S}:flood`, 'on')!;
		expect(combat.castPreview(r, 3)).toContain('12');
		expect(combat.castPreview(r, 3)).not.toContain('100000000');
	});

	it('castPreview: a count spell shows its scaled total (Scorching Ray-style, item 8)', () => {
		const r = spellRow(graph, `spell:${S}:scorch`, 'on')!;
		expect(combat.castPreview(r, 2)).toContain('3'); // count:slot+1 at slot 2 = 3
		expect(combat.castPreview(r, 3)).toContain('4'); // …4 at slot 3
	});

	it('castPreview: a duration ladder says nothing below its first rung, and permanent at its top', () => {
		const dominate = spellRow(graph, `spell:${S}:dominate`, 'on')!;
		expect(combat.castPreview(dominate, 4)).toBe(''); // below the first rung → the base stands
		expect(combat.castPreview(dominate, 5)).toBe('10 min'); // 100 rounds, said as a table says it
		const geas = spellRow(graph, `spell:${S}:geas`, 'on')!;
		expect(combat.castPreview(geas, 5)).toBe('');
		expect(combat.castPreview(geas, 9)).toContain('permanent');
	});

	it('a count cantrip (EB) does NOT die-multiply; a damage cantrip (Fire Bolt) still does (item 9)', () => {
		combat.cast(spellRow(graph, `spell:${S}:fbolt`, 'on', { charLevel: 5 })!, noModifiers); // char level 5
		expect(partDiceOf('fire', 10)).toBe(2); // die-scaling: 1d10 → 2d10 at level 5
		combat.cast(spellRow(graph, `spell:${S}:blast`, 'on', { charLevel: 5 })!, noModifiers);
		expect(partDiceOf('force', 10)).toBe(1); // count-scaling: stays 1d10 (2nd beam = separate roll)
	});

	it('the upcast roll label names the slot AND what it added (B8 provenance, item 4)', () => {
		character.play.spellSlotsSpent = { '1': 4, '2': 3 }; // spill to slot 3
		combat.cast(spellRow(graph, `spell:${S}:chromatic_orb`, 'on')!, noModifiers);
		// the slot rides the NAME (it survives the strip layout, where the note is hidden); what the
		// slot ADDED rides the note beside it
		expect(combat.journal.log[0]?.labelKey).toBe('combat.log.spell.damageSlot');
		expect(combat.journal.log[0]?.labelValues?.slot).toBe(3);
		// the upcast note says the slot's dice; a preview saying them again would be the same words twice
		expect(combat.journal.log[0]?.noteParts).toEqual([
			{ key: 'roller.note.upcast', values: { base: '3d8 fire', added: '2d8', slot: 3 } },
		]);
	});

	it('an upcast that scales more than dice keeps the preview for what the dice note does not say', () => {
		character.play.spellSlotsSpent = { '2': 3 }; // spill to slot 3
		combat.cast(spellRow(graph, `spell:${S}:scorch`, 'on')!, noModifiers);
		const notes = combat.journal.log.flatMap((entry) => entry.noteParts ?? []);
		expect(notes).toContainEqual({
			key: 'roller.note.upcastPreview',
			values: {
				slot: 3,
				preview: combat.castPreview(spellRow(graph, `spell:${S}:scorch`, 'on')!, 3),
			},
		});
	});

	it('the picker casts at the chosen slot via castAtSlot (item 1)', () => {
		const r = spellRow(graph, `spell:${S}:chromatic_orb`, 'on')!;
		combat.upcastSpell = r; // openUpcast arms this + anchors the menu (DOM); here we set it directly
		combat.castAtSlot(3, noModifiers); // pick a level-3 slot
		expect(character.play.spellSlotsSpent['3']).toBe(1);
		expect(diceOf(8)).toBe(5); // 3d8 base + 2d8 (slot 3 vs base 1)
	});

	it('an explicit slot choice (picker) upcasts from that level even with lower slots free', () => {
		const r = spellRow(graph, `spell:${S}:chromatic_orb`, 'on')!;
		expect(combat.castableSlots(r)).toEqual([1, 2, 3]); // all open slot levels offered
		combat.cast(r, noModifiers, { slot: 3 }); // deliberately burn a level-3 slot
		expect(character.play.spellSlotsSpent['3']).toBe(1);
		expect(diceOf(8)).toBe(5); // 3d8 base + 2d8 (slot 3 vs base 1)
	});
});

describe('CombatVM · effect lifecycle (EFX-4)', () => {
	let graph: ContentGraph;
	let character: Character;
	beforeEach(async () => {
		graph = await graphOf();
		character = newCharacter('valen', 'Valen', '5.5e');
		combat.graph = graph;
		combat.character = character;
	});

	it('next turn expires a round-timed effect (and only then)', () => {
		character.play.round = 1;
		character.play.effects = [
			{ iid: 'a', label: 'Bless', effects: [], positive: true, durationRounds: 2, startedRound: 1 },
			{ iid: 'b', label: 'Curse', effects: [], positive: false }, // indefinite — never expires
		];
		combat.economy.nextTurn(); // round 2 — Bless has 1 round left
		expect(character.play.effects.map((e) => e.iid)).toEqual(['a', 'b']);
		combat.economy.nextTurn(); // round 3 = started 1 + duration 2 → expired
		expect(character.play.effects.map((e) => e.iid)).toEqual(['b']);
	});

	it('B19: advanceTime skips rounds out of combat and expires what timed out', () => {
		character.play.round = 0;
		character.play.inCombat = false;
		character.play.effects = [
			// a 10-round (1 min) Bless cast outside combat + an indefinite effect
			{
				iid: 'bless',
				label: 'Bless',
				effects: [],
				positive: true,
				durationRounds: 10,
				startedRound: 0,
			},
			{ iid: 'mark', label: 'Mark', effects: [], positive: false },
		];
		combat.economy.advanceTime(1); // +1 round → 8 s in, Bless still up
		expect(character.play.round).toBe(1);
		expect(character.play.effects.map((e) => e.iid)).toEqual(['bless', 'mark']);
		combat.economy.advanceTime(10); // +1 min → round 11 ≥ 0 + 10 → Bless expires
		expect(character.play.round).toBe(11);
		expect(character.play.effects.map((e) => e.iid)).toEqual(['mark']);
	});

	it('B19: passing time is offered whether or not anything is ticking', () => {
		// the bar used to appear and vanish with the player's buffs, which is a control they could not
		// ask for. Passing time always moves the round counter, so it is never a no-op.
		character.play.effects = [{ iid: 'x', label: 'X', effects: [], positive: false }];
		character.play.round = 0;
		combat.economy.advanceTime(10);
		expect(character.play.round).toBe(10);
		expect(character.play.effects.map((e) => e.iid)).toEqual(['x']); // indefinite, so untouched
	});

	it('an expiring cast_linked effect also ends its concentration', () => {
		character.play.round = 1;
		character.play.concentration = `spell:${S}:bless`;
		character.play.effects = [
			{
				iid: 'a',
				label: 'Bless',
				source: `spell:${S}:bless`,
				effects: [],
				positive: true,
				durationRounds: 1,
				startedRound: 1,
			},
		];
		combat.economy.nextTurn();
		expect(character.play.effects).toEqual([]);
		expect(character.play.concentration).toBeNull();
	});

	it('a short rest outlives effects up to 1 h (600 rds); a long rest outlives all timed ones', () => {
		const timed = (iid: string, rounds: number) => ({
			iid,
			label: iid,
			effects: [],
			positive: true,
			durationRounds: rounds,
			startedRound: 0,
		});
		character.play.effects = [
			timed('short-lived', 10),
			timed('eight-hours', 4800),
			{ iid: 'forever', label: 'forever', effects: [], positive: false },
		];
		combat.resources.rest('short');
		expect(character.play.effects.map((e) => e.iid)).toEqual(['eight-hours', 'forever']);
		combat.resources.rest('long');
		expect(character.play.effects.map((e) => e.iid)).toEqual(['forever']);
	});

	it('a long rest ends concentration unconditionally, even with no linked effect (A13)', () => {
		character.play.hp.current = 10; // at 0 HP nothing is concentrated on, rest or no rest
		character.play.concentration = `spell:${S}:bless`; // no matching entry in play.effects
		character.play.effects = [];
		combat.resources.rest('short');
		expect(character.play.concentration).toBe(`spell:${S}:bless`); // short rest doesn't force it
		combat.resources.rest('long');
		expect(character.play.concentration).toBeNull();
	});

	it('short rest expiry uses REMAINING rounds, not total duration (A12)', () => {
		character.play.round = 999;
		character.play.effects = [
			// 1000 total but only 1 round LEFT → a 1 h short rest outlasts it
			{
				iid: 'almost-done',
				label: 'x',
				effects: [],
				positive: true,
				durationRounds: 1000,
				startedRound: 0,
			},
			// just started, 5000 rounds left → survives a short rest
			{
				iid: 'fresh-long',
				label: 'y',
				effects: [],
				positive: true,
				durationRounds: 5000,
				startedRound: 999,
			},
		];
		combat.resources.rest('short');
		// pre-fix both survived (compared totals > 600); now only the still-running one does
		expect(character.play.effects.map((e) => e.iid)).toEqual(['fresh-long']);
	});

	it('a LONG rest is eight hours, so a 24-hour effect is still running when you get up', () => {
		character.play.round = 0;
		const timed = (iid: string, durationRounds: number) => ({
			iid,
			label: iid,
			effects: [],
			positive: true,
			durationRounds,
			startedRound: 0,
		});
		character.play.effects = [
			timed('one-hour', 600), // runs out inside the rest
			timed('eight-hours', 4800), // ends exactly as the rest does
			timed('a-day', 14400), // Water Breathing: still on when you wake
			timed('a-month', 432000), // Geas
		];
		combat.resources.rest('long');
		expect(character.play.effects.map((e) => e.iid)).toEqual(['a-day', 'a-month']);
	});
});

describe('CombatVM · round counter is the persisted play.round (CVM-9)', () => {
	it('a fight counts its rounds from 1 on a clock that keeps running', async () => {
		const graph = await graphOf();
		const character = newCharacter('valen', 'Valen', '5.5e');
		combat.graph = graph;
		combat.character = character;
		character.play.inCombat = false;
		character.play.round = 7;
		combat.economy.toggleCombat(); // enter combat
		expect(character.play.round).toBe(7); // the clock is not reset (a Bless keeps its rounds)
		expect(character.play.round - character.play.fightStartRound + 1).toBe(1);
		combat.economy.nextTurn();
		expect(character.play.round).toBe(8); // advanced on the persisted field, not a VM copy
		expect(character.play.round - character.play.fightStartRound + 1).toBe(2);
	});
});

describe('CombatVM · spending a resource (UBUG-5)', () => {
	it('spends the resource pip (and has a name to toast) when clicked', async () => {
		const graph = await graphOf();
		const character = newCharacter('valen', 'Valen', '5.5e');
		character.play.autoCalc = true;
		character.play.effects = [
			{ iid: '1', label: 'Rage', effects: ['grant_resource:rage:3:long'], positive: true },
		];
		combat.graph = graph;
		combat.character = character;

		expect(combat.sheet?.resources.find((r) => r.id === 'rage')?.name).toBe('Rage');
		expect(combat.resources.resourceSpent('rage')).toBe(0);
		combat.resources.resourceClick('rage', 3, 2); // click the rightmost available pip → spend 1
		expect(combat.resources.resourceSpent('rage')).toBe(1);
	});

	it('useResource spends one per use and blocks (no change) when the pool is exhausted (UBUG-8)', async () => {
		const graph = await graphOf();
		const character = newCharacter('valen', 'Valen', '5.5e');
		character.play.autoCalc = true;
		character.play.effects = [
			{ iid: '1', label: 'Rage', effects: ['grant_resource:rage:2:long'], positive: true },
		];
		combat.graph = graph;
		combat.character = character;

		expect(combat.resources.resourceSpent('rage')).toBe(0);
		combat.resources.useResource('rage', 2);
		expect(combat.resources.resourceSpent('rage')).toBe(1);
		combat.resources.useResource('rage', 2);
		expect(combat.resources.resourceSpent('rage')).toBe(2); // now exhausted
		combat.resources.useResource('rage', 2);
		expect(combat.resources.resourceSpent('rage')).toBe(2); // blocked — stays at max, no overspend
	});

	it('clamps stale spent state so a shrunk/removed resource never shows negative left', async () => {
		const graph = await graphOf();
		const character = newCharacter('valen', 'Valen', '5.5e');
		character.play.autoCalc = true;
		character.play.effects = [
			{ iid: '1', label: 'Rage', effects: ['grant_resource:rage:2:long'], positive: true },
		];
		// stored spent (3) exceeds the live max (2), and 'ki' no longer exists at all
		character.play.resourcesSpent = { rage: 3, ki: 5 };
		combat.graph = graph;
		combat.character = character;

		expect(combat.resources.resourceSpent('rage')).toBe(2); // clamped to max, not 3
		expect(combat.resources.resourceSpent('ki')).toBe(0); // orphan → 0, no phantom pips
	});
});

describe('CombatVM · a pool pays for a cast instead of a slot (FEAT-FREE-CAST)', () => {
	const withPool = async (max: number) => {
		const graph = await graphOf();
		const character = newCharacter('valen', 'Valen', '5.5e');
		character.play.hp.current = 10; // on their feet: at 0 hit points nothing is concentrated on
		character.play.autoCalc = true;
		character.play.effects = [
			{
				iid: '1',
				label: 'Magic Initiate',
				effects: [`grant_resource:free_cast:${max}:long:spell:bless`],
				positive: true,
			},
		];
		combat.graph = graph;
		combat.character = character;
		return { graph, character };
	};

	it('spends one use of the pool and NO spell slot', async () => {
		const { graph, character } = await withPool(1);
		const before = { ...character.play.spellSlotsSpent };
		combat.cast(spellRow(graph, `spell:${S}:bless`, 'on')!, noModifiers, { pool: 'free_cast' });
		expect(combat.resources.resourceSpent('free_cast')).toBe(1);
		expect(character.play.spellSlotsSpent).toEqual(before);
		// and the cast still HAPPENED — the effect it applies is the proof it was not merely blocked
		expect(character.play.effects.some((e) => e.source === `spell:${S}:bless`)).toBe(true);
	});

	it('an exhausted pool blocks the cast entirely — no slot spent, no effect applied', async () => {
		const { graph, character } = await withPool(1);
		character.play.resourcesSpent = { free_cast: 1 };
		const before = { ...character.play.spellSlotsSpent };
		combat.cast(spellRow(graph, `spell:${S}:bless`, 'on')!, noModifiers, { pool: 'free_cast' });
		expect(character.play.spellSlotsSpent).toEqual(before);
		expect(character.play.effects.some((e) => e.source === `spell:${S}:bless`)).toBe(false);
	});

	it('a pool this character does not have pays for nothing', async () => {
		const { graph, character } = await withPool(1);
		combat.cast(spellRow(graph, `spell:${S}:bless`, 'on')!, noModifiers, { pool: 'not_a_pool' });
		expect(combat.resources.resourceSpent('free_cast')).toBe(0);
		expect(character.play.effects.some((e) => e.source === `spell:${S}:bless`)).toBe(false);
	});

	it('a cantrip is never offered a pool — it costs nothing to begin with', async () => {
		const { graph } = await withPool(1);
		expect(combat.castablePools(spellRow(graph, `spell:${S}:fire_bolt`, 'on')!)).toEqual([]);
		expect(
			combat.castablePools(spellRow(graph, `spell:${S}:bless`, 'on')!).map((p) => p.id),
		).toEqual(['free_cast']);
	});

	it('an exhausted pool is not offered', async () => {
		const { graph, character } = await withPool(1);
		character.play.resourcesSpent = { free_cast: 1 };
		expect(combat.castablePools(spellRow(graph, `spell:${S}:bless`, 'on')!)).toEqual([]);
	});
});

describe('CombatVM · stateCatalog uses the character system (CVM-bug2)', () => {
	it('lists conditions for the character system, not a hardcoded edition', async () => {
		const graph = await graphOf();
		combat.graph = graph;
		combat.character = newCharacter('valen', 'Valen', '5.5e');
		const labels = combat.effects.stateCatalog.map((c) => c.label);
		expect(labels).toContain('Prone'); // 5.5e
		expect(labels).not.toContain('Grappled'); // 5e-only
		const prone = combat.effects.stateCatalog.find((c) => c.label === 'Prone');
		expect(prone?.conditionId).toBe('prone'); // carries the id the toggle matches on
		expect(prone?.tokens).toEqual(['apply_condition:prone']); // and applies it as a condition
	});

	it('offers conditions and catalog entries as ONE list', async () => {
		const graph = await graphOf();
		combat.graph = graph;
		combat.character = newCharacter('valen', 'Valen', '5.5e');
		const cat = combat.effects.stateCatalog;
		expect(cat.some((c) => c.conditionId !== null)).toBe(true);
		expect(cat.some((c) => c.conditionId === null && c.ref !== null)).toBe(true);
		// exhaustion is the one condition kept out: it is a stepper, and a row saying only "on" would
		// double-count with it (D19)
		expect(cat.find((c) => c.conditionId === 'exhaustion')).toBeUndefined();
	});

	it('a row that declares no duration gets NO clock, rather than a default', async () => {
		combat.graph = await graphOf();
		combat.character = newCharacter('valen', 'Valen', '5.5e');
		// half_cover ships an EMPTY duration_rounds: cover lasts while you are behind the wall, so the
		// blank is the row saying "until removed" and must survive to the sheet as one
		const cover = combat.effects.stateCatalog.find((c) => c.label === 'Half Cover');
		expect(cover?.durationRounds).toBeNull();
		// what the picker then adds, in the shape the picker adds it (0 = no clock)
		combat.effects.addEffect({
			label: cover?.label ?? '',
			tokens: cover?.tokens ?? [],
			durationRounds: cover?.durationRounds ?? 0,
			ref: cover?.ref ?? null,
		});
		const added = combat.character.play.effects.at(-1);
		expect(added?.label).toBe('Half Cover');
		expect(added?.durationRounds).toBeUndefined();
		expect(added?.startedRound).toBeUndefined();
		// and a row that DOES declare one still keeps its own number
		combat.effects.addEffect({ label: 'Bless', tokens: [], durationRounds: 10 });
		expect(combat.character.play.effects.at(-1)?.durationRounds).toBe(10);
	});
});

describe('CombatVM · the state picker switches only what it owns', () => {
	it('adds a state, takes every instance of it off again, and refuses one held from elsewhere', async () => {
		combat.graph = await graphOf();
		const character = newCharacter('valen', 'Valen', '5.5e');
		combat.character = character;
		const prone = combat.effects.stateCatalog.find((c) => c.conditionId === 'prone');
		if (!prone) throw new Error('the fixture ships no Prone row');

		combat.effects.toggleState(prone);
		expect(combat.effects.presenceOf(prone).owned).toHaveLength(1);
		combat.effects.toggleState(prone);
		expect(character.play.effects).toEqual([]);

		// a spell's carrier applies the same condition among its own tokens: not the picker's to end,
		// and not a reason to put a second one beside it
		combat.effects.addEffect({ label: 'Grease', tokens: ['apply_condition:prone', 'note:slick'] });
		expect(combat.effects.presenceOf(prone).foreign).toHaveLength(1);
		combat.effects.toggleState(prone);
		expect(character.play.effects.map((e) => e.label)).toEqual(['Grease']);
	});
});

describe('CombatVM · incapacitated zeroes the action economy (G3)', () => {
	it('blocks action/bonus/reaction while incapacitated, restores when it ends', async () => {
		const graph = await graphOf();
		combat.graph = graph;
		const character = newCharacter('valen', 'Valen', '5.5e');
		character.play.autoCalc = true;
		character.play.inCombat = true;
		combat.character = character;

		// baseline: one of each slot, spending allowed
		expect(combat.economy.slotMax).toEqual({ action: 1, bonus: 1, reaction: 1 });
		expect(combat.economy.trySpend('action')).toBe(true);

		// apply Incapacitated → the id lands in facts.conditions (the row's own effects are irrelevant here)
		combat.effects.addEffect({
			label: 'Incapacitated',
			tokens: ['apply_condition:incapacitated'],
			positive: false,
		});
		expect(combat.economy.incapacitated).toBe(true);
		expect(combat.economy.slotMax).toEqual({ action: 0, bonus: 0, reaction: 0 });
		expect(combat.economy.trySpend('bonus')).toBe(false); // hard block, not exhaustion
		expect(combat.economy.trySpend('reaction')).toBe(false);

		// remove it → economy restored
		const iid = character.play.effects.find((e) => e.label === 'Incapacitated')?.iid;
		if (iid) combat.effects.removeEffect(iid);
		expect(combat.economy.incapacitated).toBe(false);
		expect(combat.economy.slotMax).toEqual({ action: 1, bonus: 1, reaction: 1 });
	});
});

/*
 * S2 SPLIT NET — pins the behavior of every area CombatVM is about to be split into (roll/log, HP,
 * action economy, rests, spell grouping, level-up, attacks). Asserts behavior (state in → state out),
 * not internal shape, so the split can regroup methods freely as long as these survive. RNG is not
 * seeded here → assert structure/labels/ranges, never exact rolled totals.
 */
describe('CombatVM · S2 split net', () => {
	let graph: ContentGraph;
	let character: Character;
	beforeEach(async () => {
		graph = await graphOf();
		character = newCharacter('valen', 'Valen', '5.5e');
		character.play.hp = { current: 20, max: 20, temp: 0 };
		character.build.classes = [classRow({ class: `class:${S}:wizard`, level: 3 })];
		character.build.spells = [
			{ spell: `spell:${S}:fire_bolt`, prepared: true, alwaysPrepared: false },
			{ spell: `spell:${S}:bless`, prepared: true, alwaysPrepared: false },
		];
		character.build.inventory = [
			inventoryRow({ item: `item:${S}:dagger`, qty: 1, equipped: true, attuned: false }),
		];
		combat.graph = graph;
		combat.character = character;
	});

	it('roll/log: rollDiceNow prepends a labelled entry with a numeric total', () => {
		const before = combat.journal.log.length;
		combat.journal.rollDiceNow({ label: 'Stealth', test: { dice: { 20: 1 }, mod: 5 } });
		expect(combat.journal.log.length).toBe(before + 1);
		expect(combat.journal.log[0]!.label).toBe('Stealth');
		expect(typeof combat.journal.log[0]!.total).toBe('number');
	});

	it('HP: damage soaks temp HP first, then current; heal clamps to max', () => {
		character.play.hp = { current: 20, max: 20, temp: 5 };
		combat.hpAmount = 8;
		combat.damage(); // 5 soaked by temp, 3 off current
		expect(character.play.hp.temp).toBe(0);
		expect(character.play.hp.current).toBe(17);
		combat.healAmount = 100;
		combat.heal(); // clamps to max
		expect(character.play.hp.current).toBe(20);
	});

	it('a granted roll can be marked used for THIS turn, and the turn clears it', () => {
		character.play.turn.usedRolls = [];
		combat.economy.toggleRollUsed('sneak_attack');
		expect(combat.economy.isRollUsed('sneak_attack')).toBe(true);
		combat.economy.toggleRollUsed('sneak_attack'); // the player's mark, so it comes off the same way
		expect(combat.economy.isRollUsed('sneak_attack')).toBe(false);

		combat.economy.toggleRollUsed('sneak_attack');
		combat.economy.nextTurn();
		expect(combat.economy.isRollUsed('sneak_attack')).toBe(false); // a turn-scoped mark dies with the turn
	});

	it('ROLL-NAME-KEY: the app-named attack is logged as a KEY, in one strike and in a volley', () => {
		const unarmed = combat.attacks.find((a) => a.id === UNARMED_STRIKE_ID)!;
		combat.rolls.rollAttackNow(unarmed);
		// the one attack that is not a content row keeps its catalog key, so a log read in another
		// language reads in THAT language rather than the one it was rolled in
		expect(combat.journal.log[0]?.labelKey).toBe('combat.attacks.unarmedStrike');

		combat.rolls.rollAttackNow(
			unarmed,
			numberedAttackRollName(unarmed, (k) => k, 2, 3),
		);
		expect(combat.journal.log[0]?.labelKey).toBe('combat.log.attackNumbered');
		expect(combat.journal.log[0]?.labelValues).toEqual({
			// the NAME rides as a catalog word, not as text — that is what keeps a numbered strike honest
			name: { catalog: 'combat.attacks', id: 'unarmedStrike' },
			index: 2,
			count: 3,
		});

		// a weapon's name is DATA and passes through: no key, the row's own word
		const dagger = combat.attacks.find((a) => a.name === 'Dagger');
		if (dagger) {
			combat.rolls.rollAttackNow(dagger);
			expect(combat.journal.log[0]?.labelKey).toBeUndefined();
			expect(combat.journal.log[0]?.label).toBe('Dagger');
		}
	});

	it('a one-press attack whose d20 shows the crit face rolls its damage as a crit', () => {
		const random = vi.spyOn(Math, 'random');
		const dice = () => (combat.journal.log[0]?.damage ?? []).flatMap((part) => part.dice);
		const twins = () => dice().filter((d) => d.role === DIE_ROLE.crit).length;
		let thrown = 0;
		try {
			for (const attack of combat.attacks) {
				random.mockReturnValue(0.999); // every die at its top face: the d20 shows 20
				combat.rolls.rollAttackNow(attack);
				thrown += dice().length - twins();
				expect(twins()).toBe(dice().length - twins()); // every die the blow made gains a twin
				random.mockReturnValue(0.5); // an 11 is no crit
				combat.rolls.rollAttackNow(attack);
				expect(twins()).toBe(0);
			}
		} finally {
			random.mockRestore();
		}
		expect(thrown).toBeGreaterThan(0); // at least one attack here rolls a die to twin
	});

	it('damage at 0 HP is a death-save failure, and a critical is the second one pressed by hand', () => {
		character.play.hp = { current: 0, max: 20, temp: 0 };
		combat.hpAmount = 3;
		combat.damage();
		expect(character.play.deathSaves.failures).toBe(1);

		// the sheet has no hit to read a critical from: the player presses the skulls it cost
		combat.toggleDeathSave('failures', 2);
		expect(character.play.deathSaves.failures).toBe(3);
		expect(character.play.death?.cause).toBe('death_saves'); // the third failure is the end
	});

	it('damage while still standing leaves the death-save track alone', () => {
		character.play.hp = { current: 12, max: 20, temp: 0 };
		combat.hpAmount = 5;
		combat.damage();
		expect(character.play.deathSaves.failures).toBe(0);
		expect(character.play.hp.current).toBe(7);
	});

	it('action economy: in combat a spell spends its slot and the second cast is blocked', () => {
		character.play.inCombat = true;
		character.play.turn.action = 0;
		const fireBolt = spellRow(graph, `spell:${S}:fire_bolt`, 'on')!;
		combat.cast(fireBolt, noModifiers); // action ct → spends the action
		expect(character.play.turn.action).toBe(1);
		combat.cast(fireBolt, noModifiers); // none left → blocked, stays 1
		expect(character.play.turn.action).toBe(1);
		combat.economy.nextTurn(); // refreshes the economy
		expect(character.play.turn.action).toBe(0);
	});

	it('coins: the purse only weighs anything when this character weighs coins', () => {
		character.play.currency = { gp: 100 };
		const items = combat.inventory.carriedLb; // the dagger, and nothing of the purse
		expect(combat.inventory.coinsLb).toBe(0);

		character.ui.coinWeight = true;
		expect(combat.inventory.coinsLb).toBe(2); // 100 coins, 50 to the pound
		expect(combat.inventory.carriedLb).toBe(items + 2);
	});

	it('coins: hiding a denomination hides it and keeps what is in it', () => {
		character.play.currency = { ep: 7 };
		combat.inventory.toggleCoin('ep');
		expect(combat.inventory.shownCoins.map((c) => c.id)).toEqual(['cp', 'sp', 'gp', 'pp']);
		expect(combat.inventory.coinOf('ep')).toBe(7);
	});

	it('a dawn pool comes back at dawn and NOT because the character slept', () => {
		// a charged item, as content says it: a pool that regains a rolled amount daily at dawn
		character.play.effects = [
			{
				iid: 'wand',
				label: 'Wand of the War Mage',
				effects: ['grant_resource:wand_charges:7:dawn(1d6+1)'],
				positive: true,
			},
		];
		character.play.resourcesSpent = { wand_charges: 7 };
		expect(combat.sheet?.resources.find((r) => r.id === 'wand_charges')?.recharge).toEqual({
			trigger: 'dawn',
			amount: '1d6+1',
		});

		combat.resources.rest('long'); // sleeping is not dawn — RAW ties the wand to the hour
		expect(character.play.resourcesSpent.wand_charges).toBe(7);

		combat.resources.passBoundary('dawn'); // 1d6+1 → between 2 and 7 charges back
		const back = 7 - (character.play.resourcesSpent.wand_charges ?? 0);
		expect(back).toBeGreaterThanOrEqual(2);
		expect(back).toBeLessThanOrEqual(7);
	});

	it('rests: a long rest clears spent slots and restores HP to max', () => {
		character.play.spellSlotsSpent = { '1': 2 };
		character.play.hp = { current: 3, max: 20, temp: 4 };
		combat.resources.rest('long');
		expect(character.play.spellSlotsSpent).toEqual({});
		expect(character.play.hp.current).toBe(20);
		expect(character.play.hp.temp).toBe(0);
	});

	it('rests: a SHORT rest returns the pact pool and leaves the leveled slots spent', () => {
		// Pact Magic is the one slot pool that recharges on a short rest, which is what makes it its
		// own pip strip rather than a row in the leveled ladder
		character.play.spellSlotsSpent = { '1': 2, [PACT_SLOT_KEY]: 2 };
		combat.resources.rest('short');
		expect(character.play.spellSlotsSpent).toEqual({ '1': 2 });
	});

	it('a log MARKER carries its catalog key, so the log is not frozen in one language', () => {
		// `log.jsonl` keeps the line verbatim, so a marker written as a finished sentence would still
		// read in the language it happened in after the player switches the UI
		character.ui.shortRestMode = 'half';
		character.play.hp = { current: 1, max: 40, temp: 0 };
		combat.startShortRest(noModifiers);
		expect(
			combat.journal.log.find((e) => e.labelKey === 'combat.notice.shortRestHealed'),
		).toMatchObject({
			labelValues: { hp: 20 },
		});
	});

	it('spell grouping: level mode yields a Cantrips group and a 1st-level group', () => {
		const keys = combat.spellList.spellGroups.map((g) => g.key);
		expect(keys).toContain('0'); // Fire Bolt (cantrip)
		expect(keys).toContain('1'); // Bless (1st level)
	});

	it('passive-senses skills persist onto the character ui, defaulting to the trio (D19)', () => {
		expect(combat.passive.passiveSkills).toEqual(['perception', 'investigation', 'insight']);
		combat.passive.togglePassive('arcana');
		expect(combat.passive.passiveSkills).toContain('arcana');
		expect(character.ui.passiveSkills).toContain('arcana'); // written onto the character, not VM-local
		combat.passive.togglePassive('perception');
		expect(combat.passive.passiveSkills).not.toContain('perception');
	});

	it('ui.spellsHidden filters a spell out of the combat list (Issue #3)', () => {
		const rowNames = () => combat.spellList.spellGroups.flatMap((g) => g.rows.map((r) => r.name));
		expect(rowNames()).toContain('Fire Bolt');
		character.ui.spellsHidden = [`spell:${S}:fire_bolt`]; // hidden via the spellbook eye
		expect(rowNames()).not.toContain('Fire Bolt');
		expect(rowNames()).toContain('Bless'); // others unaffected
	});

	it('level-up: the sheet says WHETHER you can, and the builder does the levelling', () => {
		// the control navigates to the builder in level-up mode (Hero.svelte); the sheet only decides
		// whether to offer it, because the new level asks questions only the builder can take answers to
		expect(combat.heading.canLevelUp).toBe(true);
	});

	it('attacks: an equipped weapon + Unarmed Strike are offered; attackRoll logs a roll', () => {
		// by id: a weapon's name is its row's, in the reader's language, and the unarmed strike has no
		// row to take one from — what identifies an attack is what an action token can name
		const ids = combat.attacks.map((a) => a.id);
		expect(ids).toContain('dagger');
		expect(ids).toContain(UNARMED_STRIKE_ID);
		const before = combat.journal.log.length;
		combat.attackRoll(combat.attacks[0]!, noModifiers);
		expect(combat.journal.log.length).toBe(before + 1);
	});

	it("an attack rolls with what its weapon's own property says of it (Heavy)", () => {
		const row = combat.attacks.find((a) => a.id === 'dagger')!;
		combat.attackRoll(
			{ ...row, rollModes: [{ mode: 'disadvantage', source: 'Heavy' }] },
			noModifiers,
		);
		expect(combat.journal.log[0]!.advantage).toBe('disadvantage');
	});

	it('a standard action rolls its check with the skill effects the skills panel uses', () => {
		// the Hide action IS a Stealth check: one check must not roll two ways depending on which panel
		// the player tapped it in (2014 exhaustion L1 rides `ability_checks`)
		combat.effects.addEffect({
			label: 'Exhausted',
			tokens: ['disadvantage:ability_checks'],
			positive: false,
		});
		const hide = combat.actionList.actions.find((a) => a.id === 'hide')!;
		expect(hide.skill).toBe('stealth');
		combat.actionList.actionClick(hide, noModifiers);
		expect(combat.journal.log[0]!.advantage).toBe('disadvantage');
	});

	it('a bare ability check is folded and reachable: `d20_tests` lands on it, not only on the save', () => {
		const plain = combat.sheet!.abilities.str;
		expect(plain.check.value).toBe(plain.mod);
		combat.effects.addEffect({
			label: 'Exhausted (2024)',
			tokens: ['flat_bonus:d20_tests-2'],
			positive: false,
		});
		const a = combat.sheet!.abilities.str;
		// the raw modifier is untouched (damage and DCs are built from it); the CHECK carries the penalty
		expect(a.mod).toBe(plain.mod);
		expect(a.check.value).toBe(plain.mod - 2);
		expect(a.save.value).toBe(plain.save.value - 2);
	});

	it('the attack row prints the damage its own tap rolls (a scoped bonus lands on both)', () => {
		character.play.round = 11;
		// Rage's shape in the shipped packs: a damage bonus scoped to melee Strength attacks
		combat.effects.addEffect({
			label: 'Rage',
			tokens: ['flat_bonus:damage.melee,str+2'],
			positive: true,
		});
		const row = combat.attacks.find((a) => a.id === 'dagger')!;
		combat.attackRoll(row, noModifiers);
		const rolled = combat.journal.log[0]!.damage![0]!;
		// the number on the row IS the number the roll used — the row was two lower before
		expect(rolled.mod).toBe(row.damageParts[0]!.mod);
		expect(attackNotes(row)).toContain('damage (Rage)');
	});

	it('Extra Attack: the strikes of one Attack action cost one Action between them', () => {
		character.play.inCombat = true;
		character.play.round = 9; // its own round (see the Savage Attacker test below)
		combat.effects.addEffect({
			label: 'Extra Attack',
			tokens: ['set_override:attacks:2:floor'],
			positive: true,
		});
		expect(combat.sheet!.attacksPerAction.value).toBe(2);
		const before = rolls().length;
		combat.attackRoll(combat.attacks[0]!, noModifiers);
		combat.attackRoll(combat.attacks[0]!, noModifiers);
		// both rolled, on ONE Action — the second strike rides the first's Attack action
		expect(rolls().length).toBe(before + 2);
		expect(character.play.turn.action).toBe(1);
		// the third wants a second Action, and there is none
		combat.attackRoll(combat.attacks[0]!, noModifiers);
		expect(rolls().length).toBe(before + 2);
	});

	it('Savage Attacker rerolls the WEAPON dice and leaves an effect die alone', () => {
		character.play.inCombat = true;
		// its OWN round: `combat` is a singleton and `savageUsedRound` outlives the character the
		// beforeEach replaces, so two tests spending the use in round 1 would starve the second
		character.play.round = 7;
		character.play.turn.action = 0;
		combat.effects.addEffect({
			label: 'Savage Attacker',
			tokens: ['damage_reroll'],
			positive: true,
		});
		// a damage-riding effect die (Bless-shaped): RAW it is not the weapon's die, so the reroll
		// must not touch it — before this it was rerolled along with the weapon's
		combat.effects.addEffect({
			label: 'Hex',
			tokens: ['flat_bonus:damage+1d6'],
			positive: true,
		});

		combat.attackRoll(combat.attacks[0]!, noModifiers);
		const before = combat.savagePendingEntry!.damage![0]!;
		const effectBefore = before.dice.filter((d) => d.role === DIE_ROLE.bonus);
		expect(effectBefore.length).toBeGreaterThan(0);

		combat.savageReroll();
		const after = combat.journal.log[0]!.damage![0]!;
		const effectAfter = after.dice.filter((d) => d.role === DIE_ROLE.bonus);
		// the same effect dice, face for face, on the other side of the reroll
		expect(effectAfter.map((d) => d.value)).toEqual(effectBefore.map((d) => d.value));
		// and the part still adds up to what its dice and modifier say
		expect(after.total).toBe(after.dice.reduce((n, d) => n + d.sign * d.value, 0) + after.mod);
	});

	it('Savage Attacker: a data-driven `damage_reroll` fact offers a once-per-turn reroll that never lowers the kept damage', () => {
		character.play.inCombat = true;
		character.play.round = 1;
		character.play.turn.action = 0;
		// a runtime effect carrying the data-driven marker (in real content a feat's `effects` column
		// carries it); its LABEL becomes the offer label — nothing feat-specific is hardcoded in the VM.
		combat.effects.addEffect({
			label: 'Savage Attacker',
			tokens: ['damage_reroll'],
			positive: true,
		});

		combat.attackRoll(combat.attacks[0]!, noModifiers); // Dagger (1d4) — rolls damage dice
		expect(combat.savageLabel).toBe('Savage Attacker');
		const entry = combat.savagePendingEntry!;
		expect(entry).toBe(combat.journal.log[0]);

		// re-reading the d20 REPLACES the log element; the offer names its roll by `at`, so it must
		// still be on that row rather than silently withdrawing itself
		combat.journal.amendAdvantage(entry);
		expect(combat.savagePendingEntry).toBe(combat.journal.log[0]);
		expect(combat.savagePendingEntry).not.toBe(entry);
		expect(combat.savageLabel).toBe('Savage Attacker');
		const keptBefore = combat.savagePendingEntry!.damage![0]!.total;

		combat.savageReroll();
		expect(combat.journal.log[0]!.damage![0]!.total).toBeGreaterThanOrEqual(keptBefore); // keep-higher never lowers
		// the reroll is an AMENDMENT, so it cannot overwrite provenance the roll already had — and it
		// lands BESIDE the advantage amendment above rather than replacing it
		expect(combat.journal.log[0]!.amendments).toMatchObject([
			{ kind: AMENDMENT_KIND.advantage },
			{ kind: AMENDMENT_KIND.damageReroll, source: 'Savage Attacker' },
		]);
		expect(combat.savageLabel).toBeNull(); // once-per-turn use spent

		// a second attack the SAME turn does NOT re-offer (use already spent this round)
		character.play.turn.action = 0; // free the action for a 2nd attack
		combat.attackRoll(combat.attacks[0]!, noModifiers);
		expect(combat.savageLabel).toBeNull();

		// Next turn frees the use again
		combat.economy.nextTurn();
		character.play.turn.action = 0;
		combat.attackRoll(combat.attacks[0]!, noModifiers);
		expect(combat.savageLabel).toBe('Savage Attacker');
	});

	it('SAVAGE-TAIL: a Shift-click attack arms the same reroll, and a spell in the same tray does not', () => {
		character.play.inCombat = true;
		// its OWN round, as above: `savageUsedRound` outlives the character the beforeEach replaces
		character.play.round = 12;
		character.play.turn.action = 0;
		combat.effects.addEffect({
			label: 'Savage Attacker',
			tokens: ['damage_reroll'],
			positive: true,
		});

		// Shift-click rolls nothing yet — the tray does, later, and the offer has to arm from THERE
		combat.attackRoll(combat.attacks[0]!, wantsTray);
		combat.recordTrayRolls(combat.journal.diceTray.roll());
		expect(combat.savageLabel).toBe('Savage Attacker');
		expect(combat.savagePendingEntry).toBe(combat.journal.log[0]);
		const keptBefore = combat.savagePendingEntry!.damage![0]!.total;
		combat.savageReroll();
		expect(combat.journal.log[0]!.damage![0]!.total).toBeGreaterThanOrEqual(keptBefore);

		// the use is free again, and the SAME tray now holds a spell: Savage Attacker rerolls a
		// weapon's dice, so a Fire Bolt sent through the tray must not inherit the offer
		combat.economy.nextTurn();
		combat.journal.prefill({
			label: 'Fire Bolt',
			damage: [{ dice: { 10: 1 }, mod: 0, type: 'fire' }],
		});
		combat.recordTrayRolls(combat.journal.diceTray.roll());
		expect(combat.savageLabel).toBeNull();
	});

	// the effects panel controls the user asked for: choose duration on add, edit/remove on the panel
	it('addEffect applies the chosen newEffectDuration; 0 = indefinite (no duration field)', () => {
		combat.effects.newEffectDuration = 4;
		combat.effects.addEffect({ label: 'Haste', tokens: ['flat_bonus:ac+2'], positive: true });
		const added = character.play.effects.at(-1)!;
		expect(added.label).toBe('Haste');
		expect(added.durationRounds).toBe(4);

		combat.effects.newEffectDuration = 0; // indefinite
		combat.effects.addEffect({ label: 'Curse', tokens: [], positive: false });
		expect(character.play.effects.at(-1)!.durationRounds).toBeUndefined();
	});

	it('removeEffect drops the effect by its instance id', () => {
		combat.effects.addEffect({ label: 'Temp', tokens: ['flat_bonus:ac+1'] });
		const iid = character.play.effects.at(-1)!.iid;
		const before = character.play.effects.length;
		combat.effects.removeEffect(iid);
		expect(character.play.effects.length).toBe(before - 1);
		expect(character.play.effects.some((e) => e.iid === iid)).toBe(false);
	});

	it('removing the carrier effect ends the concentration it was carrying', () => {
		combat.effects.addEffect({ label: 'Hex', tokens: [], ref: `spell:${S}:hex` });
		character.play.concentration = `spell:${S}:hex`;
		combat.effects.removeEffect(character.play.effects.at(-1)!.iid);
		// the ✕ used to leave the indicator at the top of the sheet naming a spell that was gone
		expect(character.play.concentration).toBeNull();
	});

	it('bumpEffectDuration nudges rounds, and dropping to 0 makes it indefinite', () => {
		combat.effects.newEffectDuration = 2;
		combat.effects.addEffect({ label: 'Bless2', tokens: ['flat_bonus:saves+1d4'] });
		const iid = character.play.effects.at(-1)!.iid;
		const dur = () => character.play.effects.find((e) => e.iid === iid)!.durationRounds;
		combat.effects.bumpEffectDuration(iid, 1);
		expect(dur()).toBe(3);
		combat.effects.bumpEffectDuration(iid, -3); // past 1 → indefinite
		expect(dur()).toBeUndefined();
	});

	it('setEffectDuration sets an exact typed round count; 0/blank → indefinite', () => {
		combat.effects.addEffect({ label: 'Typed', tokens: ['flat_bonus:ac+1'] });
		const iid = character.play.effects.at(-1)!.iid;
		const dur = () => character.play.effects.find((e) => e.iid === iid)!.durationRounds;
		combat.effects.setEffectDuration(iid, 7);
		expect(dur()).toBe(7);
		combat.effects.setEffectDuration(iid, 0); // typed 0 → until removed
		expect(dur()).toBeUndefined();
	});
});

/*
 * N2 executor — activateResourceOption composes resource + turn-slot spend + the action token,
 * ALL-OR-NOTHING (actions.md). Drives the real VM (economy + HP + resources). RNG unseeded → the heal
 * asserts a range, never an exact total. A `second_wind`/`action_surge` pool is granted via a play
 * effect (the same path the shipped fighter feature uses), so canAfford reads a real sheet resource.
 */
describe('CombatVM · N2 executor (activateResourceOption)', () => {
	const grant = (token: string): Character => {
		const c = newCharacter('rook', 'Rook', '5.5e');
		c.play.autoCalc = true;
		c.play.inCombat = true;
		c.play.hp = { current: 5, max: 20, temp: 0 };
		c.play.effects = [{ iid: '1', label: 'grant', effects: [token], positive: true }];
		return c;
	};
	const secondWind = (over: Partial<ResourceOption> = {}): ResourceOption => ({
		id: 'fighter_second_wind',
		resourceId: 'second_wind',
		resourceName: 'Second Wind',
		name: 'Second Wind',
		description: '',
		action: 'heal:1d10+5',
		actionType: 'bonus_action',
		cost: 1,
		available: true,
		...over,
	});

	it('heals, spends the resource AND costs the bonus action (composition)', async () => {
		const graph = await graphOf();
		const character = grant('grant_resource:second_wind:2:short');
		combat.graph = graph;
		combat.character = character;

		combat.activateResourceOption(secondWind());
		expect(character.play.hp.current).toBeGreaterThan(5); // healed (1d10+5), clamped to max
		expect(character.play.hp.current).toBeLessThanOrEqual(20);
		expect(combat.resources.resourceSpent('second_wind')).toBe(1); // one use spent
		expect(character.play.turn.bonus).toBe(1); // the bonus action was consumed
	});

	it('all-or-nothing: no bonus action left → nothing applied (HP, resource, slot untouched)', async () => {
		const graph = await graphOf();
		const character = grant('grant_resource:second_wind:2:short');
		character.play.turn.bonus = 1; // bonus already used this turn
		combat.graph = graph;
		combat.character = character;

		combat.activateResourceOption(secondWind());
		expect(character.play.hp.current).toBe(5); // no heal
		expect(combat.resources.resourceSpent('second_wind')).toBe(0); // resource NOT spent
	});

	it('all-or-nothing: pool exhausted → the bonus action is NOT spent', async () => {
		const graph = await graphOf();
		const character = grant('grant_resource:second_wind:1:short');
		character.play.resourcesSpent = { second_wind: 1 }; // the only use is gone
		combat.graph = graph;
		combat.character = character;

		combat.activateResourceOption(secondWind());
		expect(character.play.hp.current).toBe(5); // no heal
		expect(character.play.turn.bonus).toBe(0); // slot preserved (validated before any mutation)
	});

	const actionSurge = () => ({
		id: 'fighter_action_surge',
		resourceId: 'action_surge',
		resourceName: 'Action Surge',
		name: 'Action Surge',
		description: '',
		action: 'gain_action',
		actionType: 'free' as const,
		cost: 1,
		available: true,
	});

	it('gain_action grants an ADDITIONAL action this turn (Action Surge), free action costs no slot', async () => {
		const graph = await graphOf();
		const character = grant('grant_resource:action_surge:1:short');
		character.play.turn.action = 1; // the regular action is already used
		combat.graph = graph;
		combat.character = character;

		combat.activateResourceOption(actionSurge());
		expect(character.play.turn.action).toBe(1); // what was spent stays spent
		expect(combat.economy.slotMax.action).toBe(2); // …and there is one more pip to spend
		expect(combat.economy.canSpend('action')).toBe(true);
		expect(combat.resources.resourceSpent('action_surge')).toBe(1);
	});

	// RAW it grants an action; it does not un-spend one. Surging FIRST used to decrement a
	// zero spent-counter, so the use was burnt for nothing (PLAN · UBUG-11 tail).
	it('gain_action is worth a full extra action even when nothing has been spent yet', async () => {
		const graph = await graphOf();
		const character = grant('grant_resource:action_surge:1:short');
		combat.graph = graph;
		combat.character = character;

		combat.activateResourceOption(actionSurge());
		expect(character.play.turn.action).toBe(0);
		expect(combat.economy.slotMax.action).toBe(2); // two actions available, not one
	});

	it('a granted action dies with the turn', async () => {
		const graph = await graphOf();
		const character = grant('grant_resource:action_surge:1:short');
		combat.graph = graph;
		combat.character = character;

		combat.activateResourceOption(actionSurge());
		combat.economy.nextTurn();
		expect(character.play.turn.grantedActions).toBe(0);
		expect(combat.economy.slotMax.action).toBe(1);
	});

	it('rest:long grants a long rest — restores HP, resets slots, recharges pools; the consumable charge is NOT refunded', async () => {
		const graph = await graphOf();
		const character = newCharacter('rook', 'Rook', '5.5e');
		character.play.autoCalc = true;
		character.play.hp = { current: 5, max: 20, temp: 0 };
		character.play.spellSlotsSpent = { '1': 2 };
		character.play.resourcesSpent = { sorcery: 4 }; // a long-recharge pool, fully spent
		character.play.effects = [
			{
				iid: '1',
				label: 'grant',
				effects: [
					'grant_resource:angelic_slumber:1:consumable', // the potion — one-use, never auto-recharges
					'grant_resource:sorcery:4:long',
				],
				positive: true,
			},
		];
		combat.graph = graph;
		combat.character = character;

		combat.activateResourceOption({
			id: 'potion_angelic_slumber',
			resourceId: 'angelic_slumber',
			resourceName: 'Angelic Slumber',
			name: 'Potion of Angelic Slumber',
			description: '',
			action: 'rest:long',
			actionType: 'free',
			cost: 1,
			available: true,
		});

		expect(character.play.hp.current).toBe(20); // long rest restored HP to max
		expect(character.play.spellSlotsSpent).toEqual({}); // all slots back
		expect(combat.resources.resourceSpent('sorcery')).toBe(0); // long-recharge pool refilled
		expect(combat.resources.resourceSpent('angelic_slumber')).toBe(1); // the charge stays spent (consumable)
	});

	it('restore_resource regains ALL uses of a pool and spends its once/long-rest gate (Persistent Rage)', async () => {
		const graph = await graphOf();
		const character = newCharacter('rook', 'Rook', '5.5e');
		character.play.autoCalc = true;
		character.play.effects = [
			{
				iid: '1',
				label: 'grant',
				effects: [
					'grant_resource:rage:3:short_one', // the pool being restored
					'grant_resource:persistent_rage:1:long', // the "once per long rest" gate
				],
				positive: true,
			},
		];
		character.play.resourcesSpent = { rage: 3 }; // all rage spent
		combat.graph = graph;
		combat.character = character;

		combat.activateResourceOption({
			id: 'barbarian_persistent_rage',
			resourceId: 'persistent_rage',
			resourceName: 'Persistent Rage',
			name: 'Persistent Rage',
			description: '',
			action: 'restore_resource:rage',
			actionType: 'free',
			cost: 1,
			available: true,
		});
		expect(combat.resources.resourceSpent('rage')).toBe(0); // all rage back
		expect(combat.resources.resourceSpent('persistent_rage')).toBe(1); // the gate is now used

		// gate exhausted → activating again is a no-op (can't afford), rage stays as-is
		character.play.resourcesSpent = { rage: 2, persistent_rage: 1 };
		combat.activateResourceOption({
			id: 'barbarian_persistent_rage',
			resourceId: 'persistent_rage',
			resourceName: 'Persistent Rage',
			name: 'Persistent Rage',
			description: '',
			action: 'restore_resource:rage',
			actionType: 'free',
			cost: 1,
			available: true,
		});
		expect(combat.resources.resourceSpent('rage')).toBe(2); // NOT restored (gate was empty)
	});

	it('a MULTI-action option runs every `;`-token on one activation — Uncanny Metabolism regains ALL focus AND heals', async () => {
		const graph = await graphOf();
		const character = newCharacter('kai', 'Kai', '5.5e');
		character.play.autoCalc = true;
		character.play.hp = { current: 5, max: 40, temp: 0 };
		character.play.effects = [
			{
				iid: '1',
				label: 'grant',
				effects: [
					'grant_resource:focus:6:short', // the pool the multi-action restores
					'grant_resource:uncanny_metabolism:1:long', // the once/long-rest gate its cost spends
				],
				positive: true,
			},
		];
		character.play.resourcesSpent = { focus: 6 }; // all focus spent
		combat.graph = graph;
		combat.character = character;

		combat.activateResourceOption({
			id: 'monk_uncanny_metabolism_regain',
			resourceId: 'uncanny_metabolism',
			resourceName: 'Uncanny Metabolism',
			name: 'Uncanny Metabolism',
			description: '',
			action: 'restore_resource:focus;heal:1d6+2', // TWO tokens, run in order
			actionType: 'free',
			cost: 1,
			available: true,
		});
		expect(combat.resources.resourceSpent('focus')).toBe(0); // token 1: all focus back
		expect(combat.resources.resourceSpent('uncanny_metabolism')).toBe(1); // gate spent
		expect(character.play.hp.current).toBeGreaterThan(5); // token 2: healed 1d6+2 (min +3)
	});

	it('entering combat AUTO-restores a regain_on_initiative pool up to N (Perfect Focus), never beyond, gated on auto-calc', async () => {
		const graph = await graphOf();
		const character = newCharacter('kai', 'Kai', '5.5e');
		character.play.autoCalc = true;
		character.play.effects = [
			{
				iid: '1',
				label: 'grant',
				effects: ['grant_resource:focus:6:short', 'regain_on_initiative:focus:4'],
				positive: true,
			},
		];
		character.play.resourcesSpent = { focus: 5 }; // only 1 available (below 4)
		combat.graph = graph;
		combat.character = character;

		combat.toggleCombat(); // enter combat = "roll Initiative" → auto-fires the regen
		expect(character.play.inCombat).toBe(true);
		expect(combat.resources.resourceSpent('focus')).toBe(2); // restored to 4 available (6 − 4)

		// already above 4 → re-entering combat does NOT reduce/regain further
		character.play.resourcesSpent = { focus: 1 }; // 5 available (> 4)
		combat.economy.toggleCombat(); // leave
		combat.toggleCombat(); // re-enter
		expect(combat.resources.resourceSpent('focus')).toBe(1); // untouched (already ≥ 4)

		// auto-calc OFF → the app doesn't touch pools (player manages them). Assert the RAW stored spend
		// (the clamped accessor reads 0 here anyway — with auto-calc off the pool itself isn't derived).
		character.play.autoCalc = false;
		character.play.resourcesSpent = { focus: 6 };
		combat.economy.toggleCombat(); // leave
		combat.toggleCombat(); // re-enter
		expect(character.play.resourcesSpent.focus).toBe(6); // untouched — regen didn't fire
	});
});

describe('CombatVM · on_event hooks (Champion Heroic Rally)', () => {
	const wounded = (): Character => {
		const c = newCharacter('brand', 'Brand', '5.5e');
		c.play.autoCalc = true;
		c.play.hp = { current: 5, max: 40, temp: 0 };
		c.play.effects = [
			{
				iid: '1',
				label: 'Survivor',
				effects: ['on_event:turn_start:heal:5'],
				positive: true,
			},
		];
		return c;
	};

	it('runs the hooked action at a turn start — the Next-turn button, not the economy underneath it', async () => {
		const graph = await graphOf();
		const character = wounded();
		combat.graph = graph;
		combat.character = character;

		combat.nextTurn();
		expect(character.play.hp.current).toBe(10);
		combat.nextTurn();
		expect(character.play.hp.current).toBe(15); // every turn, not once
	});

	it('fires on ENTERING combat too — round 1 is the first turn, and it must not be skipped', async () => {
		const graph = await graphOf();
		const character = wounded();
		combat.graph = graph;
		combat.character = character;

		combat.toggleCombat();
		expect(character.play.hp.current).toBe(10);
	});

	it('does not fire with auto-calc off — the player is managing the sheet by hand', async () => {
		const graph = await graphOf();
		const character = wounded();
		character.play.autoCalc = false;
		combat.graph = graph;
		combat.character = character;

		combat.nextTurn();
		expect(character.play.hp.current).toBe(5);
	});
});

/*
 * Hit Dice — spend on a short rest to heal (roll die + CON, min 1); regain on a long rest, EDITION-
 * divergent (2014 half / 2024 all). The class ref isn't in this fixture graph, so the die defaults to
 * d8 (fine — we assert the mechanics: HP up, pool decrement, block, and the regain amount).
 */
describe('CombatVM · Hit Dice', () => {
	const charAt = (system: '5e' | '5.5e', level: number): Character => {
		const c = newCharacter('rook', 'Rook', system);
		c.build.classes = [classRow({ class: `class:SRD:${'fighter'}`, level })]; // no row → d8 pool of `level`
		c.play.hp = { current: 5, max: 30, temp: 0 };
		return c;
	};

	it('spendHitDie heals (min 1) and decrements the pool; blocks when empty', async () => {
		const graph = await graphOf();
		const character = charAt('5.5e', 3); // d8 × 3
		combat.graph = graph;
		combat.character = character;
		expect(combat.hitDice).toEqual([{ die: 'd8', max: 3, spent: 0, left: 3 }]);

		combat.spendHitDie('d8');
		expect(character.play.hp.current).toBeGreaterThan(5); // healed d8 + CON (min 1)
		expect(combat.resources.hitDiceSpent('d8')).toBe(1);

		character.play.hitDiceSpent = { d8: 3 }; // exhaust the pool
		const hpBefore = character.play.hp.current;
		combat.spendHitDie('d8');
		expect(character.play.hp.current).toBe(hpBefore); // blocked — no heal
		expect(combat.resources.hitDiceSpent('d8')).toBe(3); // no overspend
	});

	it('half mode: a short rest heals ½ max HP + recharges, no Hit Dice spent', async () => {
		const graph = await graphOf();
		const character = charAt('5.5e', 3); // max 30, current 5, d8×3
		character.ui.shortRestMode = 'half';
		combat.graph = graph;
		combat.character = character;
		combat.startShortRest(noModifiers);
		expect(character.play.hp.current).toBe(20); // 5 + floor(30/2) = 15
		expect(combat.resources.hitDiceSpent('d8')).toBe(0); // no dice consumed in half mode
	});

	it('dice mode: committing the picker spends the chosen Hit Dice + heals', async () => {
		const graph = await graphOf();
		const character = charAt('5.5e', 3);
		character.ui.shortRestMode = 'dice';
		combat.graph = graph;
		combat.character = character;
		combat.hdPick = { d8: 2 };
		combat.commitShortRest();
		expect(combat.resources.hitDiceSpent('d8')).toBe(2); // both chosen dice spent
		expect(character.play.hp.current).toBeGreaterThan(5); // healed from the rolls
		expect(combat.hdPick).toEqual({}); // selection reset after the rest
	});

	it('hdPickInc clamps the selection to the pool remaining', async () => {
		const graph = await graphOf();
		const character = charAt('5.5e', 3); // 3 dice
		combat.graph = graph;
		combat.character = character;
		combat.hdPick = {};
		combat.hdPickInc('d8', 5); // try to over-pick
		expect(combat.hdPick.d8).toBe(3); // capped at left = 3
		combat.hdPickInc('d8', -10);
		expect(combat.hdPick.d8).toBe(0); // floored at 0
	});

	it('long rest regains ALL Hit Dice in 5.5e, HALF (min 1) in 5e', async () => {
		const graph = await graphOf();
		// 2024: all spent dice come back
		const c24 = charAt('5.5e', 8); // d8 × 8
		c24.play.hitDiceSpent = { d8: 6 };
		combat.graph = graph;
		combat.character = c24;
		combat.resources.rest('long');
		expect(combat.resources.hitDiceSpent('d8')).toBe(0); // all 6 back

		// 2014: half the total (floor(8/2) = 4) come back → 6 spent − 4 = 2
		const c14 = charAt('5e', 8);
		c14.play.hitDiceSpent = { d8: 6 };
		combat.character = c14;
		combat.resources.rest('long');
		expect(combat.resources.hitDiceSpent('d8')).toBe(2);
	});

	/** SRD 5.1 returns HALF the Hit Dice and the player says which — only a question when the pool
	 *  mixes sizes. Barbarian 3 / Wizard 3 has six dice, so three come back. */
	describe('2014 long rest over a mixed pool', () => {
		const mixed = async (spent: Record<string, number>): Promise<Character> => {
			combat.graph = await makeTempContentRoot({
				'classes_srd.csv': [
					'id,systems,source,name_en,hit_die,saves',
					'barbarian,5e,SRD 5.1,Barbarian,d12,"str,con"',
					'wizard,5e,SRD 5.1,Wizard,d6,"int,wis"',
				].join('\n'),
			});
			const c = newCharacter('rook', 'Rook', '5e');
			c.build.classes = [
				classRow({ class: 'class:SRD 5.1:barbarian', level: 3 }),
				classRow({ class: 'class:SRD 5.1:wizard', level: 3 }),
			];
			c.play.hitDiceSpent = spent;
			combat.character = c;
			return c;
		};

		it('asks which dice return, pre-filled largest-first, and honours the answer', async () => {
			const c = await mixed({ d12: 3, d6: 3 });
			combat.rests.startLongRest(noModifiers);
			// the press opens the picker (a DOM overlay, so not visible to a node test) and takes NO rest
			expect(c.play.hitDiceSpent).toEqual({ d12: 3, d6: 3 });
			expect(combat.rests.hdRecover).toEqual({ d12: 3 }); // what it used to do unasked

			combat.rests.hdRecoverInc('d6', 1);
			expect(combat.rests.hdRecover.d6 ?? 0).toBe(0); // the budget of 3 is already chosen
			combat.rests.hdRecoverInc('d12', -2);
			combat.rests.hdRecoverInc('d6', 5);
			expect(combat.rests.hdRecover).toEqual({ d12: 1, d6: 2 }); // clamped to the room left

			combat.rests.commitLongRest();
			expect(c.play.hitDiceSpent).toEqual({ d12: 2, d6: 1 });
		});

		it('does not ask when every spent die fits the budget, or they are one size', async () => {
			const fits = await mixed({ d12: 1, d6: 2 });
			combat.rests.startLongRest(noModifiers);
			expect(fits.play.hitDiceSpent).toEqual({ d12: 0, d6: 0 }); // taken on the press

			const oneSize = await mixed({ d6: 3 });
			oneSize.build.classes = [classRow({ class: 'class:SRD 5.1:wizard', level: 6 })];
			oneSize.play.hitDiceSpent = { d6: 5 };
			combat.rests.startLongRest(noModifiers);
			expect(oneSize.play.hitDiceSpent).toEqual({ d6: 2 });
		});
	});
});

/*
 * short_one recharge (2024 Second Wind: regain ONE use on a short rest, all on a long rest). An open
 * enum member — not a boolean partial-recharge column (AGENTS.md ▸ Taste). Drives the real
 * rest() so the sheet resource carries the recharge policy end-to-end.
 */
describe('ResourceTracker · short_one partial recharge', () => {
	it('regains one use per short rest, all on a long rest', async () => {
		const graph = await graphOf();
		const character = newCharacter('rook', 'Rook', '5.5e');
		character.play.autoCalc = true;
		character.play.effects = [
			{
				iid: '1',
				label: 'SW',
				effects: ['grant_resource:second_wind:3:short_one'],
				positive: true,
			},
		];
		character.play.resourcesSpent = { second_wind: 3 }; // all three uses expended
		combat.graph = graph;
		combat.character = character;
		expect(combat.sheet?.resources.find((r) => r.id === 'second_wind')?.recharge).toEqual({
			trigger: 'short',
			amount: '1',
		});

		combat.resources.rest('short');
		expect(combat.resources.resourceSpent('second_wind')).toBe(2); // regained ONE, not all
		combat.resources.rest('short');
		expect(combat.resources.resourceSpent('second_wind')).toBe(1); // and one more
		combat.resources.rest('long');
		expect(combat.resources.resourceSpent('second_wind')).toBe(0); // long rest = all back
	});
});

describe('CombatVM · death (UBUG-15: instant death, three failures, the exhaustion ladder)', () => {
	let character: Character;
	beforeEach(async () => {
		combat.graph = await graphOf();
		character = newCharacter('mort', 'Mort', '5.5e');
		combat.character = character;
		character.play.hp = { current: 6, max: 12, temp: 0 };
	});

	it('kills instantly when the LEFTOVER damage meets the hit-point maximum (SRD example)', () => {
		combat.hpAmount = 18; // max 12, at 6 → 0 with 12 leftover = max → dead
		combat.damage();
		expect(character.play.hp.current).toBe(0);
		expect(character.play.death).toMatchObject({ cause: 'massive_damage' });
	});

	it('does NOT kill when the leftover is short of the maximum — you just drop to 0', () => {
		combat.hpAmount = 17; // 11 leftover < 12 max
		combat.damage();
		expect(character.play.hp.current).toBe(0);
		expect(character.play.death).toBeNull();
	});

	it('offers "same blow" after a two-type blow, which sums it for massive damage (R5)', () => {
		combat.hpAmount = 12; // at 6 → 0, 6 past it
		combat.damage();
		expect(combat.hp.oneBlowPastZero).toBeNull();
		combat.hpAmount = 6; // the second type, at 0 → a failure
		combat.damage();
		expect(character.play.deathSaves.failures).toBe(1);
		expect(combat.hp.oneBlowPastZero).toBe(12);
		combat.hp.oneBlow();
		expect(character.play.deathSaves.failures).toBe(0);
		expect(character.play.death).toMatchObject({ cause: 'massive_damage' }); // 12 past 0 = max
		expect(combat.hp.oneBlowPastZero).toBeNull();
	});

	it('temp HP soaks first, so it can keep the leftover under the lethal threshold', () => {
		character.play.hp.temp = 3;
		combat.hpAmount = 18; // 3 soaked → 15 hits: 6 to zero, 9 leftover < 12
		combat.damage();
		expect(character.play.death).toBeNull();
	});

	it('three death-save failures kill — including a natural 1 that lands the third', () => {
		character.play.hp.current = 0;
		character.play.deathSaves = { successes: 0, failures: 2 };
		combat.toggleDeathSave('failures', 2); // manual pip → third failure
		expect(character.play.death).toMatchObject({ cause: 'death_saves' });
	});

	it('keeps what a death save came up as until something else touches the track', () => {
		character.play.hp.current = 0;
		character.play.deathSaves = { successes: 0, failures: 0 };
		expect(combat.hp.lastDeathSave).toBeNull();
		combat.deathSave();
		const { successes, failures } = character.play.deathSaves;
		const face = combat.hp.lastDeathSave;
		expect(face?.total).toBeGreaterThan(0);
		// a natural 20 stands the character up and is still what the block says while it leaves
		if (face?.natural !== 20) expect((face?.total ?? 0) >= 10).toBe(successes > failures);
		combat.toggleDeathSave('failures', 1);
		expect(combat.hp.lastDeathSave).toBeNull();
	});

	it.each([
		{ dc: 1, held: true },
		{ dc: 99, held: false },
	])('answers a concentration save against DC $dc where it was asked', ({ dc, held }) => {
		character.play.concentration = 'spell:Test:none';
		combat.hp.owedConcentrationSaves = [{ spell: 'spell:Test:none', damage: 4, dc }];
		combat.rollConcentrationSave();
		expect(combat.hp.concentrationAnswer).toMatchObject({ dc, held });
		expect(character.play.concentration !== null).toBe(held);
		expect(combat.hp.owedConcentrationSaves).toEqual([]);
	});

	it('the top of the exhaustion ladder is lethal, and lower rungs are not', () => {
		combat.effects.setExhaustion(5);
		expect(character.play.death).toBeNull();
		combat.effects.setExhaustion(6); // the data cap (exhaustion row max_level) = death
		expect(character.play.death).toMatchObject({ cause: 'exhaustion' });
	});

	it('“I was revived” lifts you off 0 HP, clears the track and drops one exhaustion level', () => {
		combat.effects.setExhaustion(6);
		character.play.hp.current = 0;
		character.play.deathSaves = { successes: 1, failures: 3 };
		combat.revive();
		expect(character.play.death).toBeNull();
		expect(character.play.hp.current).toBe(1);
		expect(character.play.deathSaves).toEqual({ successes: 0, failures: 0 });
		expect(character.play.exhaustion).toBe(5); // else you'd revive straight back onto a lethal 6
	});

	it('reviving is a FLOOR of 1 HP — it never takes hit points away', () => {
		character.play.hp.current = 9; // died of exhaustion at 9 HP
		combat.effects.setExhaustion(6);
		combat.revive();
		expect(character.play.hp.current).toBe(9);
	});
});

describe.each(['5e', '5.5e'] as const)(
	'ResourceTracker · exhaustion on rest (UBUG-14, %s)',
	(sys) => {
		it('a long rest removes ONE exhaustion level; a short rest removes none', async () => {
			const graph = await graphOf();
			const character = newCharacter('worn', 'Worn', sys);
			character.play.exhaustion = 3;
			combat.graph = graph;
			combat.character = character;

			combat.resources.rest('short');
			expect(character.play.exhaustion).toBe(3); // RAW: only a LONG rest removes a level
			combat.resources.rest('long');
			expect(character.play.exhaustion).toBe(2);
			combat.resources.rest('long');
			combat.resources.rest('long');
			expect(character.play.exhaustion).toBe(0);
			combat.resources.rest('long'); // never goes negative
			expect(character.play.exhaustion).toBe(0);
		});
	},
);

/** Load a whole real edition into a graph (like the content tests) — the Rage buff spans the real
 *  effects.csv / conditions.csv / resource_options.csv rows, so a hand-stub wouldn't exercise them. */
const realGraph = (pack: string): Promise<ContentGraph> => loadPacks(pack);

describe('CombatVM · using the Rage resource ENTERS Rage (chip → buff, not a bare counter)', () => {
	let character: Character;
	beforeEach(async () => {
		combat.graph = await realGraph('srd-2024');
		character = newCharacter('grog', 'Grog', '5.5e');
		character.build.classes = [classRow({ class: `class:${S}:barbarian`, level: 3 })];
		// standing: a Rage ends at 0 hit points, where a bare new character starts
		character.play.hp.current = 20;
		combat.character = character;
	});

	it('clicking the Rage chip applies the Rage buff AND spends one use', () => {
		expect(combat.sheet?.resources.find((r) => r.id === 'rage')?.max).toBe(3);
		expect(character.play.effects).toHaveLength(0);
		combat.useResourceOrEnter('rage', 3);
		expect(character.play.effects.some((e) => e.label === 'Rage')).toBe(true);
		expect(combat.resources.resourceSpent('rage')).toBe(1);
	});

	it('re-entering Rage refreshes, never STACKS a second Rage effect (state, not a pool)', () => {
		combat.useResourceOrEnter('rage', 3);
		combat.useResourceOrEnter('rage', 3);
		expect(character.play.effects.filter((e) => e.label === 'Rage')).toHaveLength(1);
	});

	it('the Rage buff carries the STR-check advantage as a LIVE fact (every STR check), not just a note', () => {
		combat.useResourceOrEnter('rage', 3);
		const sheet = combat.sheet;
		expect(sheet?.facts.advantage.some((a) => a.target === 'check.str')).toBe(true);
		expect(sheet?.facts.advantage.some((a) => a.target === 'save.str')).toBe(true);
	});

	it('UBUG-16: the Rage chip costs its Bonus Action in combat', () => {
		combat.economy.toggleCombat();
		combat.useResourceOrEnter('rage', 3);
		expect(character.play.turn.bonus).toBe(1);
	});

	it('entering Rage marks is_raging and ENDS concentration (RAW: cannot maintain while raging)', () => {
		character.play.concentration = `spell:${S}:hold_person`; // pretend a prior concentration spell
		combat.useResourceOrEnter('rage', 3);
		expect(combat.cantConcentrate).toBe(true); // the Rage condition's blocks_concentration marker (data-driven)
		combat.endConcentrationIfBroken(); // the reactive call the combat page fires on state change
		expect(character.play.concentration).toBeNull();
	});
});

describe('CombatVM · UBUG-16 — a resource chip RUNS its action, it is not a bare counter', () => {
	let character: Character;
	beforeEach(async () => {
		combat.graph = await realGraph('srd-2024');
		character = newCharacter('valen', 'Valen', '5.5e');
		character.build.classes = [classRow({ class: `class:${S}:fighter`, level: 5 })];
		character.play.hp = { current: 4, max: 40, temp: 0 };
		combat.character = character;
	});

	it('the Second Wind chip HEALS and spends the Bonus Action, not just a use', () => {
		combat.economy.toggleCombat();
		expect(combat.sheet?.resources.some((r) => r.id === 'second_wind')).toBe(true);
		combat.useResourceOrEnter('second_wind', 2);
		expect(character.play.hp.current).toBeGreaterThan(4); // 1d10 + fighter level actually rolled
		expect(character.play.turn.bonus).toBe(1); // the RAW Bonus Action was charged
		expect(combat.resources.resourceSpent('second_wind')).toBe(1);
	});

	it('all-or-nothing: with the Bonus Action gone, the chip heals nothing and spends nothing', () => {
		combat.economy.toggleCombat();
		combat.economy.usePip('bonus', 0); // bonus action already used this turn
		combat.useResourceOrEnter('second_wind', 2);
		expect(character.play.hp.current).toBe(4);
		expect(combat.resources.resourceSpent('second_wind')).toBe(0);
	});

	it('the `available` guard is enforced by the EXECUTOR, not just greyed in the panel', () => {
		character.build.classes = [classRow({ class: `class:${S}:barbarian`, level: 15 })];
		const gate = (combat.sheet?.resourceOptions ?? []).find(
			(o) => o.resourceId === 'persistent_rage',
		);
		expect(gate?.available).toBe(false); // out of combat, its window is shut
		combat.resources.useResource('rage', 3); // spend one so a restore would be visible
		combat.useResourceOrEnter('persistent_rage', 1);
		expect(combat.resources.resourceSpent('rage')).toBe(1); // nothing was restored
		expect(combat.resources.resourceSpent('persistent_rage')).toBe(0); // and nothing was charged
	});

	it('says so when a conditional ability window OPENS, and not on the first look', () => {
		character.build.classes = [classRow({ class: `class:${S}:barbarian`, level: 15 })];
		const opened = () =>
			(combat.sheet?.resourceOptions ?? []).find((o) => o.resourceId === 'persistent_rage')
				?.available === true;

		toasts.length = 0;
		combat.resources.noticeOpenedWindows(); // first pass RECORDS — opening the sheet announces nothing
		expect(opened()).toBe(false);
		expect(toasts.length).toBe(0);

		combat.economy.toggleCombat(); // combat start is the window
		expect(opened()).toBe(true);
		combat.resources.noticeOpenedWindows();
		expect(toasts.some((m) => m.includes('Persistent Rage'))).toBe(true);

		const said = toasts.length;
		combat.resources.noticeOpenedWindows(); // still open, still the same fact — said once
		expect(toasts.length).toBe(said);
	});

	it('a pool with SEVERAL actions stays a manual counter — the player picks in Actions', () => {
		character.build.classes = [classRow({ class: `class:${S}:monk`, level: 5 })];
		combat.economy.toggleCombat();
		const opts = (combat.sheet?.resourceOptions ?? []).filter((o) => o.resourceId === 'focus');
		expect(opts.length).toBeGreaterThan(1); // Flurry / Patient Defense / Step of the Wind
		combat.useResourceOrEnter('focus', 5);
		expect(combat.resources.resourceSpent('focus')).toBe(1); // decremented…
		expect(character.play.turn.bonus).toBe(0); // …but no action was picked, so none was charged
	});
});

describe('PanelLayout · a saved layout is reconciled with the panels that exist (N1)', () => {
	it('picks a tab independently for each set of column tabs', () => {
		const c = newCharacter('columns', 'Columns', '5e');
		const layout = new PanelLayout(undefined, undefined, () => c.ui);
		const narrow = ['actions', 'spells', 'inventory'];
		const broad = ['actions', 'inventory'];
		layout.pickColumnTab(narrow, 'spells');
		layout.pickColumnTab(broad, 'inventory');
		layout.pickColumnTab(narrow, 'features');
		expect(layout.activeColumnTab(narrow)).toBe('spells');
		expect(layout.activeColumnTab(broad)).toBe('inventory');
		expect(layout.activeColumnTab(['skills', 'features'])).toBe('skills');
	});

	it('hides and restores tabs without changing their saved selection or the other layout', () => {
		const c = newCharacter('arrange', 'Arrange', '5e');
		const layout = new PanelLayout(undefined, undefined, () => c.ui);
		const group = ['actions', 'spells'];
		layout.pickColumnTab(group, 'spells');
		layout.toggleTabShown('columns', 'spells');
		expect(layout.tabShown('columns', 'spells')).toBe(false);
		expect(layout.tabShown('phone', 'spells')).toBe(true);
		expect(layout.activeColumnTab(group, ['actions'])).toBe('actions');
		layout.toggleTabShown('columns', 'spells');
		expect(layout.activeColumnTab(group)).toBe('spells');
	});

	it('appends a panel added after the layout was saved, and drops one since removed', () => {
		const layout = new PanelLayout();
		const shipped = layout.columns.flat().map((p) => p.id);
		// what an older app version wrote: no `inventory`, plus a panel that has since been deleted
		layout.restore([['skills'], ['attacks', 'a-panel-we-removed']]);
		const restored = layout.columns.flat().map((p) => p.id);
		expect(restored).not.toContain('a-panel-we-removed');
		expect(restored).toContain('inventory');
		// every shipped panel is reachable — there is no UI to add a missing one back
		expect([...restored].sort()).toEqual([...shipped].sort());
	});

	it('puts the Character panel where Features stood, once, for a layout saved with Features and Notes', () => {
		const layout = new PanelLayout();
		layout.restore([
			['skills', 'features', 'spells'],
			['attacks', 'effects', 'actions', 'inventory', 'notes'],
		]);
		expect(layout.columns.map((col) => col.map((p) => p.id))).toEqual([
			['skills', 'character', 'spells'],
			['attacks', 'effects', 'actions', 'inventory'],
		]);
	});

	it('moves a panel by keyboard, within a column and across to the other, and persists it', () => {
		// the drag was the only way to arrange the screen; a keyboard user could not get back out of a
		// layout they did not choose
		const saved: string[][] = [];
		const layout = new PanelLayout((cols) => saved.push(cols.flat()));
		const ids = () => layout.columns.map((col) => col.map((p) => p.id));
		const [first = [], second = []] = ids();
		const [top = '', below = ''] = first;

		layout.movePanel(top, PANEL_MOVE.down);
		expect(ids()[0]?.slice(0, 2)).toEqual([below, top]);

		layout.movePanel(top, PANEL_MOVE.right);
		expect(ids()[0]).not.toContain(top);
		expect(ids()[1]).toContain(top);
		expect(ids()[1]?.length).toBe(second.length + 1);

		// at an edge it is a no-op, not a wrap or a drop
		const before = ids();
		layout.movePanel(below, PANEL_MOVE.up);
		layout.movePanel(below, PANEL_MOVE.left);
		expect(ids()).toEqual(before);

		expect(saved).toHaveLength(2); // each real move round-trips onto the character
	});

	it('leaves an up-to-date layout exactly as saved, order included', () => {
		const layout = new PanelLayout();
		// built from the SHIPPED set, reversed, so "up to date" stays true when a panel is added —
		// a hardcoded list here would fail the next time one is, and say nothing about reconciliation
		const shipped = layout.columns.flat().map((p) => p.id);
		const saved = [shipped.slice(0, 2).reverse(), shipped.slice(2).reverse()];
		layout.restore(saved);
		expect(layout.columns.map((col) => col.map((p) => p.id))).toEqual(saved);
	});

	it('round-trips a collapsed panel — and a sheet SECTION, which is not a panel at all', () => {
		// PANEL-COLLAPSE-PERSIST: collapse was the one third of "collapses, reorders and hides" that
		// lived in view-model state, so a panel a player folded away opened itself on the next launch
		const saved: string[][] = [];
		const layout = new PanelLayout(
			() => {},
			(ids) => saved.push(ids),
		);
		layout.toggle('skills');
		layout.toggle('abilities'); // a SECTION — it has no card and is in no column
		expect(saved.at(-1)?.sort()).toEqual(['abilities', 'skills']);

		// …and re-opening one takes it back out rather than storing `false`
		layout.toggle('skills');
		expect(saved.at(-1)).toEqual(['abilities']);

		const next = new PanelLayout();
		next.restoreCollapsed(saved.at(-1));
		expect(next.collapsed.abilities).toBe(true);
		expect(next.collapsed.skills).toBeUndefined();
	});
});

/*
 * UBUG-11 — a class action that says "make two Unarmed Strikes" MAKES them. The verb fires the real
 * attack path, so each strike carries the same to-hit and damage a tap on the Attacks panel would;
 * the whole flurry costs the option's ONE bonus action, never one per strike.
 */
describe('CombatVM · an action that attacks (UBUG-11)', () => {
	const flurry = (over: Partial<ResourceOption> = {}): ResourceOption => ({
		id: 'monk_flurry',
		resourceId: 'focus',
		resourceName: 'Focus',
		name: 'Flurry of Blows',
		description: '',
		action: `attack:${UNARMED_STRIKE_ID}:2`,
		actionType: 'bonus_action',
		cost: 1,
		available: true,
		...over,
	});
	const monk = (): Character => {
		const c = newCharacter('kel', 'Kel', '5.5e');
		c.play.autoCalc = true;
		c.play.inCombat = true;
		c.play.effects = [
			{ iid: '1', label: 'grant', effects: ['grant_resource:focus:3:short'], positive: true },
		];
		return c;
	};

	it('rolls one entry per strike, and spends ONE bonus action for the pair', async () => {
		const graph = await graphOf();
		const character = monk();
		combat.graph = graph;
		combat.character = character;
		const before = rolls().length;

		combat.activateResourceOption(flurry());

		expect(rolls().length - before).toBe(2); // two strikes, two log entries
		expect(character.play.turn.bonus).toBe(1); // ONE bonus action, not one per strike
		expect(combat.resources.resourceSpent('focus')).toBe(1);
		// numbered, so the log says WHICH strike each line was — in throw order, like a volley's beams,
		// because the two were recorded as ONE action
		expect(rolls()[0]?.label).toMatch(/1\/2$/);
		expect(rolls()[1]?.label).toMatch(/2\/2$/);
		// one action, so one group — and each strike keeps an identity of its own, which is what an
		// amendment matches on: sharing a millisecond made re-reading one rewrite both
		const [a, b] = rolls();
		expect(a?.group).toBeTruthy();
		expect(b?.group).toBe(a?.group);
		expect(a?.at).not.toBe(b?.at);
	});

	it('a weapon the character has not got is surfaced, not silently skipped', async () => {
		const graph = await graphOf();
		const character = monk();
		combat.graph = graph;
		combat.character = character;
		const before = rolls().length;

		combat.activateResourceOption(flurry({ action: 'attack:greatsword_we_do_not_carry:2' }));

		expect(rolls().length).toBe(before); // nothing rolled…
		expect(character.play.turn.bonus).toBe(1); // …though the action was still spent (all-or-nothing
		expect(combat.resources.resourceSpent('focus')).toBe(1); // validates the COST, not the content)
	});

	it('a missing count means one strike, and a silly one is capped rather than obeyed', async () => {
		const graph = await graphOf();
		const character = monk();
		combat.graph = graph;
		combat.character = character;

		const before = rolls().length; // the tray is a singleton, so count the DELTA

		combat.activateResourceOption(flurry({ action: `attack:${UNARMED_STRIKE_ID}` }));
		expect(rolls().length - before).toBe(1);
		// unnumbered when there is only one — the numbering is the fact under test, so it is asserted
		// as the ABSENCE of an "i/N" rather than on the strike's word
		expect(rolls()[0]?.label).not.toMatch(/\d+\/\d+/);

		character.play.turn.bonus = 0; // fresh turn for the second activation
		combat.activateResourceOption(flurry({ action: `attack:${UNARMED_STRIKE_ID}:500` }));
		expect(rolls().length - before).toBe(1 + 12); // capped, not five hundred log lines
	});
});

/** UBUG-11 against the REAL content: the shipped Flurry row must actually carry the attack verb, in
 *  BOTH editions. A synthetic option proves the executor; only this proves the feature. */
describe.each([
	['srd-2024', '5.5e' as const, 'SRD 5.2.1'],
	['srd-2014', '5e' as const, 'SRD 5.1'],
])('CombatVM · Flurry of Blows really strikes (%s)', (pack, system, source) => {
	let character: Character;
	beforeEach(async () => {
		combat.graph = await realGraph(pack);
		character = newCharacter('kel', 'Kel', system);
		character.build.classes = [classRow({ class: `class:${source}:monk`, level: 5 })];
		character.play.inCombat = true;
		combat.character = character;
	});

	it('the shipped option fires two Unarmed Strikes instead of toasting a note', () => {
		const flurry = combat.sheet?.resourceOptions.find((o) => o.id.endsWith('flurry_of_blows'));
		expect(flurry?.action).toBe(`attack:${UNARMED_STRIKE_ID}:2`);
		if (!flurry) return;
		const before = rolls().length;
		combat.activateResourceOption(flurry);
		expect(rolls().length - before).toBe(2);
		expect(character.play.turn.bonus).toBe(1); // one Bonus Action for the pair
	});
});

describe('CombatVM · the death-save track belongs to being at 0 HP', () => {
	let character: Character;
	beforeEach(async () => {
		combat.graph = await graphOf();
		character = newCharacter('valen', 'Valen', '5.5e');
		combat.character = character;
	});

	it('healing out of 0 HP clears it — RAW "reset to zero when you regain any hit points"', () => {
		character.play.hp = { current: 0, max: 20, temp: 0 };
		character.play.deathSaves = { successes: 1, failures: 2 };
		combat.healAmount = 5;
		combat.heal();
		combat.syncDyingState();
		expect(character.play.hp.current).toBe(5);
		expect(character.play.deathSaves).toEqual({ successes: 0, failures: 0 });
	});

	it('a long rest fills to the EFFECTIVE max, manual max and hp_max effect together (A14)', () => {
		character.play.hp = { current: 5, max: 30, temp: 4 }; // a MANUAL max of 30
		combat.effects.addEffect({
			label: 'Aid',
			tokens: ['flat_bonus:hp_max+5'],
			positive: true,
			durationRounds: 0, // one the rest does not outlast: an expired one takes its 5 with it
		});
		expect(combat.hpMax).toBe(35); // what heal and the bar already use
		combat.resources.rest('long');
		expect(character.play.hp.current).toBe(35);
		expect(character.play.hp.temp).toBe(0);
	});

	it('filling the third success pip by hand stabilises, like the rolled track does', () => {
		character.play.hp = { current: 0, max: 20, temp: 0 };
		character.play.deathSaves = { successes: 2, failures: 1 };
		combat.toggleDeathSave('successes', 2); // the third pip
		// stable is the track itself: the three successes that say so, and every failure forgotten
		expect(character.play.deathSaves).toEqual({ successes: 3, failures: 0 });
		// a stable character rolls nothing…
		const rolls = combat.journal.log.length;
		combat.deathSave();
		expect(combat.journal.log.length).toBe(rolls);
		// …and their next hit starts the dying over rather than continuing it
		combat.hpAmount = 3;
		combat.damage();
		expect(character.play.deathSaves).toEqual({ successes: 0, failures: 1 });
	});

	it('a dead character keeps their track — one can die at full hit points', () => {
		character.play.hp = { current: 20, max: 20, temp: 0 };
		character.play.deathSaves = { successes: 0, failures: 3 };
		character.play.death = { cause: 'death_saves' };
		combat.syncDyingState();
		expect(character.play.deathSaves.failures).toBe(3);
	});
});

describe('CombatVM · the concentration saves hits leave owed are a queue', () => {
	let graph: ContentGraph;
	let character: Character;
	const bless = `spell:${S}:bless`;
	beforeEach(async () => {
		graph = await graphOf();
		character = newCharacter('valen', 'Valen', '5.5e');
		character.play.hp = { current: 200, max: 200, temp: 0 };
		combat.graph = graph;
		combat.character = character;
		combat.hp.owedConcentrationSaves = [];
		combat.cast(spellRow(graph, bless, 'on')!, noModifiers);
	});
	const hit = (amount: number) => {
		combat.hpAmount = amount;
		combat.damageType = null;
		combat.damage();
	};

	it('two hits before a roll owe two saves, oldest first — the second does not replace the first', () => {
		hit(30);
		hit(10);
		expect(combat.hp.owedConcentrationSaves.map((save) => save.dc)).toEqual([15, 10]);
	});

	it('"that was one hit" merges them into one, at the DC of the damage they sum to', () => {
		hit(30);
		hit(10);
		combat.hp.mergeOwedConcentrationSaves();
		expect(combat.hp.owedConcentrationSaves).toEqual([{ dc: 20, damage: 40, spell: bless }]);
	});

	it('a roll answers the oldest and leaves the rest owed while the spell holds', () => {
		hit(30);
		hit(10);
		combat.rollConcentrationSave();
		const held = character.play.concentration === bless;
		// a miss ends the spell, and nothing is owed for a spell that is gone
		expect(combat.hp.owedConcentrationSaves.map((save) => save.dc)).toEqual(held ? [10] : []);
	});

	it('waving the oldest off leaves the next one owed', () => {
		hit(30);
		hit(10);
		combat.dismissConcentrationSave();
		expect(combat.hp.owedConcentrationSaves.map((save) => save.dc)).toEqual([10]);
		expect(character.play.concentration).toBe(bless);
	});
});

// ITEM-ACTS: a pool that never refills, spent to its end, marks its item as used — derived, so
// giving a charge back takes the mark away
describe('CombatVM · an item used up', () => {
	it('shows "(used)" after the name while its consumable pool is empty, and not after', async () => {
		const graph = await loadPacks('srd-2024');
		const character = newCharacter('vex', 'Vex', '5.5e');
		character.build.inventory = [
			inventoryRow({
				item: 'item:SRD 5.2.1:ring_of_three_wishes',
				qty: 1,
				equipped: true,
				attuned: false,
			}),
		];
		combat.graph = graph;
		combat.character = character;
		const iid = character.build.inventory[0]?.iid ?? '';
		const name = () => combat.inventory.rows[0]?.name ?? '';
		const fresh = name();
		character.play.resourcesSpent = { [`ring_of_three_wishes@${iid}`]: 3 };
		expect(name()).not.toBe(fresh);
		expect(name()).toContain(fresh);
		character.play.resourcesSpent = { [`ring_of_three_wishes@${iid}`]: 2 };
		expect(name()).toBe(fresh);
	});
});
