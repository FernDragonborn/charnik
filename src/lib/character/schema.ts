/*
 * The character model (`characters/<slug>/character.json`).
 *
 * Two hard separations, per docs/plan.md:
 *   - **build/definition** (what the character IS — chosen at build/level-up) vs
 *     **runtime/play-state** (what changes during play — HP, slots, conditions…).
 *     Resetting play never touches the build; a long rest only edits `play`.
 *   - **references, not copies**: content is stored as `type:source:id` refs (the loader's
 *     effectiveId). A default save is refs-only; a *bundle* export (later) embeds the rows.
 *     Missing referenced content is handled at render time (loader.resolveRefs) — the model
 *     just holds the ref.
 *
 * A character is **bound to its system** (`5e`/`5.5e`) at creation and always renders in it.
 * Carries `schemaVersion` so old saves migrate forward. The append-only roll log lives in a
 * sibling `log.jsonl`, NOT here, so it can't bloat the character file.
 */
import { ENFORCEMENT, RULE_SECTIONS } from './rule-enforcement';
import { z } from 'zod';
import { CHARACTER_SCHEMA_VERSION } from '../schema/version';

// single owners re-exported (half the app imports these here): systems from rules/pipeline (F7/D2),
// ability ids from rules/core (F3).
import { SYSTEMS } from '../rules/pipeline';
export { SYSTEMS };
export { ABILITY_IDS as ABILITIES } from '../rules/core';
import { ABILITY_IDS as ABILITIES } from '../rules/core';

/** A content reference: `type:source:id` (loader effectiveId). */
const ref = z.string().min(1);
/** An identity of its own — for a character, an inventory row, a class row — so that a message or an
 *  undo can name "that potion" rather than whatever sits at a position by the time it arrives.
 *  Random (UUID v4), never derived from a name and never a path: the array holds the order, and a
 *  time-ordered id would say when the thing was made. Minted where it is missing, which is what
 *  gives one to a row a hand-edited file added. */
const mintedId = z
	.string()
	.min(1)
	.default(() => crypto.randomUUID());
// underscore REQUIRED: `slugify` emits snake_case (E3) — without `_` here every multi-word
// character name failed validation and refused to save; hyphens stay accepted for pre-E3 saves
const slug = z
	.string()
	.regex(/^[a-z0-9][a-z0-9_-]*$/, 'slug: lowercase, digits, underscores/hyphens');

export const abilityScores = z.object(
	Object.fromEntries(ABILITIES.map((a) => [a, z.number().int().min(1).max(30)])) as Record<
		(typeof ABILITIES)[number],
		z.ZodNumber
	>,
);

// --- build / definition -------------------------------------------------------

const classEntry = z.object({
	class: ref,
	level: z.number().int().min(1).max(20),
	subclass: ref.optional(),
	/** The row's own identity, which `slotPicks` is keyed by. A save written while the keys named a
	 *  row INDEX is given one by its migration, which moves the keys onto it (`migrations.ts`). */
	rowId: mintedId,
});

/** The tallest exhaustion ladder a character may carry. The DATA owns the real ceiling (a condition
 *  row's `max_level`), so this is only the sanity bound the save schema validates against — but the
 *  stepper has to know it, because a level the schema refuses is a character that can never be saved
 *  again and nothing would say so. */
export const EXHAUSTION_MAX = 20;

/** The ceiling on a `+N` item's chosen bonus. The SRD stops at +3; the cap is higher so a
 *  homebrew row may offer more, and finite so a saved number cannot be arbitrary. */
const MAX_ITEM_BONUS = 10;

export const inventoryEntry = z.object({
	iid: mintedId,
	item: ref,
	qty: z.number().int().min(1).default(1),
	equipped: z.boolean().default(false),
	attuned: z.boolean().default(false),
	/** The mundane item a TEMPLATE magic item is — a Flame Tongue is "any Simple or Martial weapon",
	 *  so which weapon it is belongs to the player who found it, not to the content row. Absent for
	 *  every item that states its own dice or names its own `base_item_id`. */
	base: ref.optional(),
	/** Which of the bonuses a `+1/+2/+3` row offers this one IS, for the same reason `base` exists:
	 *  the SRD prints ONE entry per kind and the rarity sets the number, so two Weapons +N in a party
	 *  are different weapons. Absent until the player answers, and an unanswered row grants nothing —
	 *  the app does not pick a +1 on their behalf. Read by `item_bonus` in the row's own tokens. */
	bonus: z.number().int().min(1).max(MAX_ITEM_BONUS).optional(),
	/** The one of a row's `choice_options` this instance IS — Ring of Resistance's damage type — or
	 *  the id of the `option` row it is, where the row's varieties are rows (a Belt of Hill Giant
	 *  Strength). The same argument as `bonus` one step over: two rings in a party are different
	 *  rings, so the answer is the instance's and not the shared row's. A `slug`, because every
	 *  answer the SRD asks for is an id, and unanswered grants nothing. */
	choice: slug.optional(),
});

const spellEntry = z.object({
	spell: ref,
	/** Prepared casters toggle this; always-prepared (domain/feat) can't be unset. */
	prepared: z.boolean().default(false),
	alwaysPrepared: z.boolean().default(false),
	/** A spell learned from a particular class's book. Copied spells use no level-up allowance. */
	spellbook: z.object({ caster: ref, copied: z.literal(true).optional() }).optional(),
});

/** What a spell-granting feat (Magic Initiate) was answered with: which class list its spells come
 *  from, which ability casts them, and the spell refs selected for this feat instance. */
const featSpellChoice = z.object({
	/** Bare class id of the chosen spell list (`wizard`) — the list is the feat's access map. */
	list: z.string(),
	ability: z.enum(ABILITIES),
	spells: z.array(ref).optional(),
});

/** Per-slot ASI/feat picks, keyed by slot key (`"<classIndex>:<level>"`, plus `"origin"` for the
 *  background feat's skill grant). Mirrors the builder's draft maps so a level-up can RESTORE the
 *  slots it already filled (shown filled, applied once) instead of re-offering + double-applying them
 *  (UBUG-13). Absent on pre-UBUG-13 saves → slots open blank and boosts stay carried flat (old path). */
const slotPicksSchema = z.object({
	/** slot key → feat ref, or the `__asi__` sentinel for a plain ASI. */
	feats: z.record(z.string(), z.string()).default({}),
	/** slot key → ASI allocation (+2 one, or +1 two). */
	asi: z
		.record(
			z.string(),
			z.object({ shape: z.enum(['2', '1-1']), picks: z.array(z.enum(ABILITIES)) }),
		)
		.default({}),
	/** slot key → the half-feat +1 ability choice (Grappler STR/DEX, Epic Boon any). */
	featAbility: z.record(z.string(), z.enum(ABILITIES)).default({}),
	/** slot key → §C feat proficiency-grant picks (Skilled), in the order they were made: a skill by
	 *  its bare id, a tool as `tool.<id>`. */
	featSkills: z.record(z.string(), z.array(z.string())).default({}),
	/** slot key → §D feat spell-grant answers (Magic Initiate's list + casting ability). */
	featSpells: z.record(z.string(), featSpellChoice).default({}),
});

const buildSchema = z.object({
	name: z.string().min(1),
	species: ref.optional(),
	/** Chosen species sub-option (2014 subrace / 2024 lineage), a `species_option` ref. */
	speciesOption: ref.optional(),
	speciesSpellAbility: z.enum(ABILITIES).optional(),
	/** The cantrip an origin's `cantrip_choice` was answered with, a `spell` ref. */
	speciesCantrip: ref.optional(),
	background: ref.optional(),
	/** ≥1 for a built character; empty is allowed mid-creation. */
	classes: z.array(classEntry).default([]).transform(withUniqueRowIds),
	abilities: abilityScores,
	/** Proficient skill ids (e.g. "athletics"). */
	skills: z.array(z.string()).default([]),
	/** Skill proficiencies granted by a feat's §C choice-grant (Skilled), kept SEPARATE from `skills`
	 *  (class/background picks) so the builder's class-skill cap counter isn't inflated on edit. Merged
	 *  into skill proficiency at derive, exactly like a class-chosen skill. */
	featSkills: z.array(z.string()).default([]),
	/** Skill proficiencies granted by the SPECIES' own choice-grant, kept separate from both lists
	 *  above for the same reason `featSkills` is: the class-skill cap counts class picks, and a
	 *  species grant that inflated it would quietly cost the player a proficiency. */
	speciesSkills: z.array(z.string()).default([]),
	/** §D: every spell-granting feat this character has TAKEN, with the two answers it asked for. One
	 *  entry per instance — Magic Initiate is repeatable and each instance is its own list, its own
	 *  ability and its own caster profile. Flat for the derive, exactly like `featSkills`; the
	 *  per-slot copy under `slotPicks.featSpells` is what a level-up restores from. */
	featSpells: z.array(featSpellChoice.extend({ feat: ref, key: z.string() })).default([]),
	/** MASTERY-HALF: the weapon KINDS whose mastery property this character may use, as bare weapon
	 *  ids — the same vocabulary `grant_proficiency:weapon.<id>` names. A 2024-only rule: 2014 has no
	 *  weapon mastery and ships no grant, so this stays empty there. Re-chosen at level-up like every
	 *  other picked option (RAW swaps one on a Long Rest, which is the same edit). */
	masteries: z.array(z.string()).default([]),
	/** The forms this character KNOWS, as monster refs keyed by the form's id (`wild_shape`) — for a
	 *  feature whose forms are chosen ahead of time (2024 Wild Shape's Known Forms). A feature that
	 *  names no count keeps nothing here: 2014 allows any eligible beast the druid has seen. */
	forms: z.record(z.string(), z.array(ref)).default({}),
	/** The OPTIONS chosen for a class feature that asks for some (a Pact Boon, the Eldritch
	 *  Invocations), as bare `option` ids keyed by the feature's bare id — bare like every content →
	 *  content link, so a homebrew option of a shipped feature is held the same way. */
	options: z.record(z.string(), z.array(z.string())).default({}),
	/** FINESSE-ABILITY: which ability a finesse weapon is swung with, keyed by weapon KIND — a +1
	 *  Rapier is a Rapier, the same key `masteries` uses. RAW hands the player this choice; the app
	 *  defaults to the bigger modifier and only stores an entry once they have said otherwise, so an
	 *  absent key means "whichever is higher" and no save has to be migrated. It matters beyond the
	 *  modifier itself: the answer is an effect SCOPE, so Rage pays out on a rapier swung with Strength
	 *  and not on the same rapier swung with Dexterity. */
	finesseAbility: z.record(z.string(), z.enum(['str', 'dex'])).default({}),
	/** Skill ids with **expertise** (double proficiency — Rogue/Bard). Subset of `skills`. */
	expertise: z.array(z.string()).default([]),
	/** Tool proficiencies, as bare `item` ids of category `tool` — the same id a
	 *  `grant_proficiency:tool.<id>` names, so a class grant and a player's pick are one vocabulary.
	 *  Bare and not a ref, like `skills`, because a homebrew pack's thieves' tools are still thieves'
	 *  tools. What the SRD never listed stays free text in `customTools`. */
	tools: z.array(z.string()).default([]),
	/** Additional-class tool choices keyed by class ref. */
	classToolPicks: z.record(ref, z.array(z.string())).optional(),
	/** Allocated ability boosts (5.5e background / ASIs), applied at the feature layer on top
	 *  of the base `abilities` scores. Kept separate from base so point-buy stays 8–15 and the
	 *  boost keeps its provenance. Species boosts flow through the effects engine, not here.
	 *  Keyed by ability id (partial — only boosted abilities appear). */
	abilityBoosts: z.record(z.string(), z.number().int()).default({}),
	/** Chosen saving-throw proficiencies (usually from class; stored explicitly). */
	saves: z.array(z.enum(ABILITIES)).default([]),
	feats: z.array(ref).default([]),
	/** Per-slot ASI/feat picks so level-up restores filled slots (UBUG-13); see `slotPicksSchema`. */
	slotPicks: slotPicksSchema.default({
		feats: {},
		asi: {},
		featAbility: {},
		featSkills: {},
		featSpells: {},
	}),
	/** Known languages, as `language:source:id` refs. */
	languages: z.array(ref).default([]),
	/** Languages the rules would give this character and the table does not (Free mode): refs, kept so
	 *  the grant stays off when the character is opened again. */
	droppedLanguages: z.array(ref).default([]),
	/** Languages and tools the player simply TYPED — a table's own tongue, a trade no pack ships.
	 *  Free text and not refs: a language computes nothing, and a typed tool has no row to read an
	 *  ability off, so it prints as a proficiency and rolls nothing. A tool that HAS a row is picked
	 *  into `tools` above and gets the check. */
	customLanguages: z.array(z.string()).default([]),
	customTools: z.array(z.string()).default([]),
	inventory: z.array(inventoryEntry).default([]).transform(withUniqueIids),
	spells: z.array(spellEntry).default([]),
	/** Photo file name (sibling of character.json — NOT base64 in the JSON). */
	photo: z.string().optional(),
	notes: z.string().default(''),
});

// --- runtime / play-state -----------------------------------------------------

/** A runtime effect/condition instance: a catalog ref or a custom text effect, with an
 *  optional duration in rounds that a round counter auto-expires. */
/** What put an effect on, when a rule did rather than the player — so the rule that ends it takes
 *  off its own and nothing else. An open enum: more rules put states on. */
export const EFFECT_CAUSE = {
	/** The drop to 0 hit points: Unconscious, until a hit point comes back. */
	zeroHp: 'zero_hp',
} as const;

const effectInstance = z.object({
	iid: z.string().min(1),
	label: z.string().min(1),
	/** Catalog effect ref, if it came from one. */
	source: ref.optional(),
	/** Free text for unknown/custom effects (inert display). */
	text: z.string().optional(),
	/** Bounded-vocab tokens the effects engine interprets (optional). */
	effects: z.array(z.string()).default([]),
	positive: z.boolean().default(false),
	/** Absent = indefinite; else expires after N rounds from `startedRound`. */
	durationRounds: z.number().int().min(0).optional(),
	startedRound: z.number().int().min(0).optional(),
	/** The rule that put it on (`EFFECT_CAUSE`); absent for one the player added. */
	cause: z.string().optional(),
});

/**
 * An effect's `iid` is how the Effects panel keys its rows and how one is taken off, so two effects
 * sharing one break the list and make a single ✕ remove both — and an inventory row's `iid` and a
 * class row's `rowId` are identities for the same reason. Nothing the app writes repeats an id, but
 * a file edited by hand or put together elsewhere can — so a repeat is given an id of its own every
 * time a character is read. The first holder keeps the one it has.
 */
function withUniqueIids<Row extends { iid: string }>(rows: Row[]): Row[] {
	const seen = new Set<string>();
	return rows.map((row) => {
		const repeated = seen.has(row.iid);
		seen.add(row.iid);
		return repeated ? { ...row, iid: crypto.randomUUID() } : row;
	});
}
function withUniqueRowIds<Row extends { rowId: string }>(rows: Row[]): Row[] {
	const seen = new Set<string>();
	return rows.map((row) => {
		const repeated = seen.has(row.rowId);
		seen.add(row.rowId);
		return repeated ? { ...row, rowId: crypto.randomUUID() } : row;
	});
}

/** What killed the character. An OPEN enum — a new lethal rule (drowning, a homebrew doom clock) is a
 *  member, never another boolean on play-state. AGENTS.md ▸ Taste (open enums, never booleans) */
const DEATH_CAUSES = ['massive_damage', 'death_saves', 'exhaustion'] as const;
export type DeathCause = (typeof DEATH_CAUSES)[number];

/** What a note card is about. An OPEN enum: the kinds the app offers are these, and a card of a kind
 *  a later version or a player's own file names stays whole, shown under its own name. */
export const NOTE_CARD_KIND = { person: 'person', place: 'place', todo: 'todo' } as const;

const noteCard = z.object({
	/** A GUID: a card is moved and shared whole, so it is never told apart by a counter. */
	id: z.string().min(1),
	kind: z.string().min(1),
	name: z.string(),
	text: z.string().default(''),
	/** A thing to do that is done stays, struck through, until the player removes it. */
	done: z.boolean().default(false),
	/** The journal session the card was met in, by its heading's words; absent for a card kept
	 *  outside any session. The journal shows it under that session. */
	session: z.string().optional(),
});
export type NoteCard = z.infer<typeof noteCard>;

const playSchema = z.object({
	speciesCantrip: z.object({ row: ref, spell: ref }).optional(),
	restOptions: z.record(z.string(), z.string()).optional(),
	hp: z.object({
		current: z.number().int(),
		/** Manual max override; absent → derived from build. */
		max: z.number().int().optional(),
		temp: z.number().int().min(0).default(0),
	}),
	/** What the player writes while playing, one line per bullet. Play-state rather than build: it
	 *  is the session's record, where `build.notes` is who the character was made to be. */
	notes: z.string().default(''),
	/** What the player keeps about the world the character meets — a person, a place, a thing left
	 *  to do — each a name with a few words, beside the session-by-session `notes`. */
	cards: z.array(noteCard).default([]),
	/** Hit dice spent since the last long rest (keyed by die, e.g. "d10"). */
	hitDiceSpent: z.record(z.string(), z.number().int().min(0)).default({}),
	/** Spell slots spent, keyed by slot level "1".."9" (+ "pact" for warlock). */
	spellSlotsSpent: z.record(z.string(), z.number().int().min(0)).default({}),
	/** Spell slots a feature GAVE on top of the table's, keyed by slot level "1".."9" (the `gain_slot`
	 *  verb — Wild Resurgence). They are slots like any other until a Long Rest takes them away. */
	spellSlotsGained: z.record(z.string(), z.number().int().min(0)).default({}),
	/** Class/feature resource uses spent, keyed by resource id (rage, ki…). */
	resourcesSpent: z.record(z.string(), z.number().int().min(0)).default({}),
	/** The purse, keyed by coin id (`cp`…`pp`). Play-state, not an inventory row: money is spent and
	 *  earned every session and answers a different question than a stack of arrows
	 *  (`rules/currency.ts`). Absent key = none of that coin. */
	currency: z.record(z.string(), z.number().int().min(0)).default({}),
	/** Experience points earned. Play-state for the reason the purse is: it is gained at the table,
	 *  session by session, and nothing about who the character IS changes when it moves — the level it
	 *  has earned is a level-up the player still takes in the builder. Counted only where the
	 *  character tracks it (`ui.levelingMode`). */
	xp: z.number().int().min(0).default(0),
	effects: z.array(effectInstance).default([]).transform(withUniqueIids),
	/** Spell ref currently concentrated on, or null. */
	concentration: ref.nullable().default(null),
	/** The FORM the character is in (Wild Shape), or null. Like concentration it is a ref, not a
	 *  clock: the stat block's numbers and the form's timer ride an ordinary carrier effect in
	 *  `effects` whose `source` is the same monster ref (`character/forms.ts`). `id` names the form
	 *  whose rules granted it (`wild_shape`). `hpBefore` is present exactly when the form has hit
	 *  points of its own (2014): the character's own current HP, waiting, while `hp.current` counts
	 *  the form's. */
	form: z
		.object({
			id: slug,
			monster: ref,
			hpBefore: z.number().int().optional(),
			/** The inventory rows the form WEARS, by `iid`, where its rules say equipment works only
			 *  when worn. Everything else has merged into the form or fallen, and does nothing. */
			worn: z.array(z.string()).default([]),
		})
		.nullable()
		.default(null),
	/** Effects-auto engine on. Off → derived stats drop their effect layers (flat bonuses,
	 *  advantage, conditions) and show base values only (docs/plan.md effects global toggle). */
	autoCalc: z.boolean().default(true),
	deathSaves: z
		.object({ successes: z.number().int().min(0).max(3), failures: z.number().int().min(0).max(3) })
		.default({ successes: 0, failures: 0 }),
	/** The character is DEAD, and what killed them (null = alive). One object rather than a bare
	 *  `dead` boolean + a sibling cause, so the state can't disagree with itself; `cause` is an OPEN
	 *  enum — a new lethal rule is a member, not another flag. Cleared only by `revive()` (a revival
	 *  effect), never by healing: RAW, hit points don't un-kill you. */
	death: z
		.object({
			cause: z.enum(DEATH_CAUSES),
			/** The Exhaustion level the character DIED with. A revival returns them with one fewer than
			 *  this — not one fewer than whatever the level is by then, which a player may already have
			 *  lowered by hand while the character lay dead. Absent on a death recorded before the
			 *  level was kept. */
			exhaustion: z.number().int().min(0).max(EXHAUSTION_MAX).optional(),
		})
		.nullable()
		.default(null),
	/** Exhaustion level. The real ceiling is DATA (the exhaustion condition row's `max_level`, 6 in
	 *  both editions) and the stepper clamps to it; this is only a generous sanity bound so a homebrew
	 *  ladder taller than 6 still validates (D19). The stepper clamps to `EXHAUSTION_MAX` as well —
	 *  above it a character validates nowhere and every later save throws, silently. */
	exhaustion: z.number().int().min(0).max(EXHAUSTION_MAX).default(0),
	/** Whether the action-economy is being tracked. Off → no turnbar, no action/bonus/reaction
	 *  enforcement (rolls always go through); on → attacks/spells spend their slot and are blocked
	 *  when the slot is exhausted. */
	inCombat: z.boolean().default(false),
	/** The game's clock in six-second rounds — what every timed effect counts against. It only ever
	 *  runs forward: a turn, a skip of time and a rest move it, and entering a fight does not. */
	round: z.number().int().min(0).default(0),
	/** The `round` the current fight began at, so the turnbar can say "Round 3" of THIS fight while the
	 *  clock behind it keeps the effects' time. */
	fightStartRound: z.number().int().min(0).default(0),
	/** Action-economy for the current turn: pips SPENT of each slot (base max 1 until a feature
	 *  grants extras), and feet of movement used. `Next turn` resets these + advances `round`. */
	turn: z
		.object({
			action: z.number().int().min(0).default(0),
			bonus: z.number().int().min(0).default(0),
			reaction: z.number().int().min(0).default(0),
			move: z.number().int().min(0).default(0),
			/** Additional actions granted for THIS turn only (Action Surge) — they raise the max, they
			 *  do not un-spend what was used. A one-turn fact rather than an effect, so it survives with
			 *  effects-auto off and dies with the turn. Absent on saves written before it existed → 0. */
			grantedActions: z.number().int().min(0).default(0),
			/** Strikes made inside the Attack action this turn. Extra Attack buys several strikes for one
			 *  Action, so the slot is charged on every `attacksPerAction`-th strike rather than on each
			 *  one. Absent on saves written before it existed → 0. */
			attacksMade: z.number().int().min(0).default(0),
			/** Feature rollables the player has marked as USED this turn (Sneak Attack's once-per-turn).
			 *  Marked by hand, never by rolling: most granted rolls have no per-turn limit, and a marker
			 *  that appeared on its own would invent one. Turn-scoped, so `Next turn` clears it. */
			usedRolls: z.array(z.string()).default([]),
		})
		.default({
			action: 0,
			bonus: 0,
			reaction: 0,
			move: 0,
			grantedActions: 0,
			attacksMade: 0,
			usedRolls: [],
		}),
});

// --- ui / per-character view preferences --------------------------------------

/** Short-rest healing model (per-character rules variant): `dice` = RAW Hit-Dice spend, `half` = the
 *  ½-max-HP video-game/house variant. An OPEN enum — a new model is a member, not a boolean. */
export const ruleOverridesSchema = z
	.partialRecord(z.enum(RULE_SECTIONS), z.enum(Object.values(ENFORCEMENT)))
	.default({})
	.catch({});

export const SHORT_REST_MODES = ['dice', 'half'] as const;
export type ShortRestMode = (typeof SHORT_REST_MODES)[number];

/** How a character levels (per-character rules variant): `milestone` = the table says when, and XP
 *  is not counted; `xp` = experience points are tracked against the edition's advancement table.
 *  An OPEN enum — a third way to level is a member, not a boolean. */
/**
 * What the hit-point block plays at 0 hit points, while the death saves are counted. `none` is a
 * member and not the absence of one: a block that stands still is a choice a player makes, and the
 * one `app.reduceMotion` makes for them.
 */
export const DOWN_MOTIONS = [
	'none',
	'rays-hellfire',
	'pressure',
	'waves',
	'burning-edge',
	'hatch',
	'liquid',
	'arrows',
] as const;
export type DownMotion = (typeof DOWN_MOTIONS)[number];
export const DEFAULT_DOWN_MOTION: DownMotion = 'rays-hellfire';
/** The motion a character's stored choice names. The field is an OPEN enum — a save written by a
 *  later Charnik may name a motion this one does not draw — so an unknown name plays the default
 *  rather than failing the whole character. */
export const downMotionOf = (stored: string): DownMotion =>
	DOWN_MOTIONS.find((motion) => motion === stored) ?? DEFAULT_DOWN_MOTION;

const LEVELING_MODES = ['milestone', 'xp'] as const;
export type LevelingMode = (typeof LEVELING_MODES)[number];

/** What a form does with species traits its rules shed — see `ui.formSpecies`. */
export const FORM_SPECIES = { shed: 'shed', kept: 'kept' } as const;
const FORM_SPECIES_MODES = [FORM_SPECIES.shed, FORM_SPECIES.kept] as const;

/** Per-character sheet preferences (not build, not play — resetting play keeps these). */
const uiSchema = z
	.object({
		/** Combat-sheet panel layout: one array of panel ids per column (left, right). */
		panelColumns: z.array(z.array(z.string())).optional(),
		/** Active tab for each compact column, keyed by the ordered tabs it contains. */
		columnTabs: z.record(z.string(), z.string()).default({}),
		compactPanelColumns: z.record(z.string(), z.array(z.array(z.string()))).default({}),
		playTabsHidden: z
			.object({
				phone: z.array(z.string()).default([]),
				columns: z.array(z.string()).default([]),
			})
			.prefault({}),
		/** The panels and sections this character has COLLAPSED, by id. Additive the way
		 *  `actionsHidden` is — absent means expanded, so every save written before this opens as it
		 *  always did. Holds the two sheet sections (`abilities`, `combat`) alongside the panel ids,
		 *  which is why it is never reconciled against the panel list: a filter over the columns would
		 *  drop both of them. */
		panelsCollapsed: z.array(z.string()).default([]),
		/** A player's own order for the rows INSIDE a panel, keyed by panel id. Only the panels whose
		 *  rows are derived need it — the inventory's order is its own array. Reconciled against the
		 *  rows that exist on every read (`combat/row-order.ts`). */
		rowOrder: z.record(z.string(), z.array(z.string())).default({}),
		/** Build/edit mode for THIS character: Strict enforces its system's rules, Free lifts them.
		 *  Stored per character (not a global setting), Strict by default. */
		strict: z.boolean().default(true),
		/** Sections of the sheet with a rule of their own, against `strict`. Additive: absent → none. */
		ruleOverrides: ruleOverridesSchema,
		/** Spells the user hid from the combat sheet via the spellbook's eye toggle (effectiveIds,
		 *  `source:id`). Additive: absent → shown. The combat spell list filters these out. */
		spellsHidden: z.array(z.string()).default([]),
		/** Spells pinned to the top of the combat spell list, by full ref (`spell:source:id`) — the same
		 *  identity `spellsHidden` uses, so the star and the eye agree about what a spell is (D3). A save
		 *  written with bare ids simply pins nothing until the star is tapped again. */
		spellsPinned: z.array(z.string()).default([]),
		/** Descriptions this character reads in the PLAYER's own words, keyed `type:source:id` → locale
		 *  → prose. A cache over the content, never an edit of it: the CSV is untouched and clearing an
		 *  entry brings the shipped text back. Per character by default so two characters may read the
		 *  same item differently; the promoted ones live in `overrides.json` instead. */
		textOverrides: z.record(z.string(), z.record(z.string(), z.string())).default({}),
		/** Which skills show in the passive-senses row (Pin skills). Absent → the default trio
		 *  (Perception / Investigation / Insight). Stored per character, not a global. */
		passiveSkills: z.array(z.string()).optional(),
		/** Short-rest healing model (a per-character rules variant). `dice` = RAW (spend Hit Dice via
		 *  the short-rest popover); `half` = the popular non-book variant (heal ½ max HP, no dice — the
		 *  Baldur's Gate 3 model). Default `dice` (ship SRD-faithful); old saves without it migrate there. */
		shortRestMode: z.enum(SHORT_REST_MODES).default('dice'),
		/** How this character levels. `milestone` by default: XP is optional in both editions' play, and
		 *  a counter nobody asked for is one more thing on the sheet. */
		levelingMode: z.enum(LEVELING_MODES).default('milestone'),
		/** Standard actions hidden from the Actions panel, by action id. Stored here and not on the
		 *  view-model: a hidden row that came back on the next launch was a preference the app kept
		 *  forgetting, while a hidden SPELL had always survived — one question, two answers. */
		actionsHidden: z.array(z.string()).default([]),
		/** The reverse list, for the actions a character starts WITHOUT (`ACTION_DEFAULT.hidden`):
		 *  the ones the player opened. Its own list rather than a default in `actionsHidden`, because a
		 *  save written before such a row existed has an `actionsHidden` that never names it. */
		actionsShown: z.array(z.string()).default([]),
		/** Features hidden from the Features panel, and features pinned above it, by `type:source:id`.
		 *  Same shape and same rules as the spell pair. Keyed by the ROW, so a feature a multiclass
		 *  holds twice is one entry: a player hiding "Ability Score Improvement" means all of them. */
		featuresHidden: z.array(z.string()).default([]),
		featuresPinned: z.array(z.string()).default([]),
		/** Every other row pinned to Mine, as `<kind>|<id>` (`combat/mine.ts`): attacks and actions by
		 *  their row ids, resources by pool id, skills by key, items by inventory entry. Spells and
		 *  features keep their own lists above — a pin is one fact, and those lists already are it. */
		rowsPinned: z.array(z.string()).default([]),
		/** How Mine orders its rows: grouped by kind, or in the player's own order across kinds (kept
		 *  in `rowOrder.mine`). An open enum read through `mineOrderOf`. */
		mineOrder: z.string().default('kind'),
		/** Whether an empty Mine still offers its starter set (`mineStarterOf`): `offer` until the
		 *  player pins it or declines it, for the character on every screen. */
		mineStarter: z.string().default('offer'),
		/** The phone's own row order and pins (`character/arrangement.ts`). Absent until the player
		 *  first arranges on a phone, and until then the phone reads the desktop's. */
		phoneArrangement: z
			.object({
				rowOrder: z.record(z.string(), z.array(z.string())).default({}),
				spellsPinned: z.array(z.string()).default([]),
				featuresPinned: z.array(z.string()).default([]),
				rowsPinned: z.array(z.string()).default([]),
			})
			.optional(),
		/** Coin denominations this character does not use, hidden from the purse (electrum is why this
		 *  exists). A view preference, so hiding a coin never touches what is in it. */
		coinsHidden: z.array(z.string()).default([]),
		/** Does this character's carried weight count their coins (50 to the pound)? A per-character
		 *  rules variant like `shortRestMode`, OFF by default: most tables do not weigh money, and a
		 *  purse that silently encumbers you is a rule nobody asked for. */
		coinWeight: z.boolean().default(false),
		/** What a form does with the character's SPECIES traits, where its rules shed them (2024 Wild
		 *  Shape keeps "class features; languages; and feats" and names no species trait). A table
		 *  ruling like `shortRestMode`: `shed` is the text, `kept` is how many tables play it. */
		formSpecies: z.enum(FORM_SPECIES_MODES).default(FORM_SPECIES.shed),
		/** Does a shot spend the ammunition it fires? The same kind of per-character variant, and OFF
		 *  by default for the same reason: most tables do not count arrows. */
		trackAmmunition: z.boolean().default(false),
		/** The motion this character's hit-point block plays at 0 hit points, by `DOWN_MOTIONS` id —
		 *  read through `downMotionOf`. A view preference like the panel layout, and the app's
		 *  `reduceMotion` stands over it without changing it. */
		downMotion: z.string().default(DEFAULT_DOWN_MOTION),
	})
	.prefault({});

// --- character ----------------------------------------------------------------

export const characterSchema = z.object({
	schemaVersion: z.number().int().default(CHARACTER_SCHEMA_VERSION),
	id: slug,
	uid: mintedId,
	/** How many times this file has been written. Each write states the next one, and a copy whose
	 *  `rev` is not the file's is a copy of an older file (`repository.ts` ▸ `saveCharacter`). */
	rev: z.number().int().min(0).default(0),
	system: z.enum(SYSTEMS),
	build: buildSchema,
	play: playSchema,
	ui: uiSchema,
});

const isPlainRecord = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

/** The stored file whose unknown keys a save carries forward: one at this schema version or newer.
 *  An older file's unknown keys are the names its migrations renamed away, not data. */
function carriedFrom(raw: string): unknown {
	try {
		const stored: unknown = JSON.parse(raw);
		const version = (stored as { schemaVersion?: unknown } | null)?.schemaVersion;
		return typeof version === 'number' && version >= CHARACTER_SCHEMA_VERSION ? stored : null;
	} catch {
		return null; // a file that is not JSON has no keys to carry
	}
}

/** The parts whose keys this build knows, for {@link withUnknownKeysOf}. */
const KNOWN_KEYS = {
	character: new Set(Object.keys(characterSchema.shape)),
	build: new Set(Object.keys(buildSchema.shape)),
	play: new Set(Object.keys(playSchema.shape)),
	ui: new Set(Object.keys(uiSchema.unwrap().shape)),
};

/**
 * `next` as it is written, plus every key of the stored file this build does not know — at the top
 * level and in `build`, `play` and `ui`. The schema strips unknown keys on read, so without this a
 * field a newer Charnik added (an additive change keeps `schemaVersion`), or one written by hand, is
 * erased by the first save of an older one. The types stay strict: only the written JSON carries them.
 */
export function withUnknownKeysOf(
	storedText: string | null,
	next: Character,
): Record<string, unknown> {
	const stored = storedText === null ? null : carriedFrom(storedText);
	const keep = (from: unknown, known: Set<string>, into: object): Record<string, unknown> => {
		const out: Record<string, unknown> = { ...into };
		if (isPlainRecord(from))
			for (const [key, value] of Object.entries(from)) if (!known.has(key)) out[key] = value;
		return out;
	};
	const top = isPlainRecord(stored) ? stored : {};
	return {
		...keep(top, KNOWN_KEYS.character, next),
		build: keep(top.build, KNOWN_KEYS.build, next.build),
		play: keep(top.play, KNOWN_KEYS.play, next.play),
		ui: keep(top.ui, KNOWN_KEYS.ui, next.ui),
	};
}

/** The one place a class row or an inventory row is made, so each leaves with an identity of its
 *  own. Takes what the file may omit and answers the row as a character holds it. */
export const classRow = (row: z.input<typeof classEntry>) => classEntry.parse(row);
export const inventoryRow = (row: z.input<typeof inventoryEntry>) => inventoryEntry.parse(row);

export type Character = z.infer<typeof characterSchema>;
export type CharacterPlay = z.infer<typeof playSchema>;
export type CharacterUi = z.infer<typeof uiSchema>;
export type EffectInstance = z.infer<typeof effectInstance>;

/** A fresh, valid character bound to a system. Abilities default to 10 (unset). */
export function newCharacter(
	id: string,
	name: string,
	system: (typeof SYSTEMS)[number],
): Character {
	return characterSchema.parse({
		schemaVersion: CHARACTER_SCHEMA_VERSION,
		id,
		system,
		build: {
			name,
			abilities: Object.fromEntries(ABILITIES.map((a) => [a, 10])),
		},
		play: { hp: { current: 0, temp: 0 } },
	});
}

/** Validate a raw parsed character (post-migration). Returns zod's SafeParseReturn. */
export function parseCharacter(data: unknown) {
	return characterSchema.safeParse(data);
}
