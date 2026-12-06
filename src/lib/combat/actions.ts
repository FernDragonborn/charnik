/*
 * The standard combat actions list (Dash, Hide, Grapple…), system-aware (2014/2024). Pure.
 * Split out of the old combat/helpers.ts junk-drawer.
 */
import { signed } from '#lib/util/format.ts';
import type { System } from '#lib/rules/pipeline.ts';
import type { CharacterSheet, SkillId } from '#lib/character/derive.ts';

/** A standard combat action row (Dash, Hide, Grapple…). `roll` is present for the ones that make a
 *  check; `hint` shows its live modifier.
 *
 *  Everything a reader SEES is a catalog key, not a word: this is a closed rules vocabulary the UI
 *  names, and a check's roll name travels as a key for the same reason a tapped stat's does — the
 *  log keeps the line verbatim. */
/** Where a standard action's words live in the catalog. */
const ACTION_CATALOG = 'combat.action';

export interface StandardAction {
	id: string;
	nameKey: string;
	/** The same name as a word a sentence carries — "{name} used" names the action in the reader's
	 *  language, wherever that sentence is read again. */
	nameWord: { catalog: string; id: string };
	hint: string;
	descKey: string;
	/** Short right-side tag: action / contest / → roll / → Attacks. */
	markerKey: string;
	/** `[roll-name key, modifier]` for the actions that make a check. */
	roll?: [string, number];
	/** The skill that check IS, so the roll picks up the same effects the skills panel's own row does
	 *  (advantage, Bless dice, a reroll floor). Present exactly when `roll` is. */
	skill?: SkillId;
	/** Whether pressing it spends the turn's Action. */
	cost: ActionCost;
	/** The verbs taking it in combat runs — Dodge puts on the catalog's Dodging, so what it gives is a
	 *  content row like every other state, and the chips and the strip say it. */
	verbs?: string;
	/** Whether a character starts with it on the panel. A row hidden by default is shown only once the
	 *  player opens its own eye, and no preset reaches it. */
	byDefault: ActionDefault;
}

export const ACTION_COST = { action: 'action', free: 'free' } as const;
export const ATTACK_ACTION_ID = 'attack';
export type ActionCost = (typeof ACTION_COST)[keyof typeof ACTION_COST];
export const ACTION_DEFAULT = { shown: 'shown', hidden: 'hidden' } as const;
export type ActionDefault = (typeof ACTION_DEFAULT)[keyof typeof ACTION_DEFAULT];

const MARKER = {
	free: 'combat.action.markerFree',
	action: 'combat.action.markerAction',
	contest: 'combat.action.markerContest',
	roll: 'combat.action.markerRoll',
	attacks: 'combat.action.markerAttacks',
} as const;

/** The rows themselves: what an action IS. Its name, description and roll-name keys are derived from
 *  the id (`combat.action.<id>`, `…Desc`, `…Roll`), so an action is spelled in exactly one place —
 *  the catalog — and a new one is a line here plus its entries there. */
const ROWS: {
	id: string;
	marker: keyof typeof MARKER;
	/** The skill its check rolls, when it makes one. */
	skill?: SkillId;
	/** Only in this system — Study is a 2024 action. */
	system?: System;
	verbs?: string;
	byDefault?: ActionDefault;
}[] = [
	{ id: ATTACK_ACTION_ID, marker: 'attacks' },
	{ id: 'dash', marker: 'action' },
	{ id: 'disengage', marker: 'action' },
	{ id: 'dodge', marker: 'action', verbs: 'apply_effect:dodging' },
	{ id: 'hide', marker: 'roll', skill: 'stealth' },
	{ id: 'search', marker: 'roll', skill: 'perception' },
	{ id: 'study', marker: 'roll', skill: 'arcana', system: '5.5e' },
	{ id: 'grapple', marker: 'contest', skill: 'athletics' },
	{ id: 'shove', marker: 'contest', skill: 'athletics' },
	{ id: 'help', marker: 'action' },
	{ id: 'ready', marker: 'action' },
	{ id: 'utilize', marker: 'action' },
	// not a rule: the one row the panel keeps for the player who goes looking under the eyes
	{ id: 'cry', marker: 'free', byDefault: ACTION_DEFAULT.hidden },
];

/** The standard combat actions (Dash, Hide, Grapple…); roll ones reference live skills. Pure. */
export function standardActions(sheet: CharacterSheet | null, system: System): StandardAction[] {
	const sk = (k: SkillId) => sheet?.skills[k]?.value ?? 0;
	// 2024 renamed 2014's "Use an Object" to "Utilize" — the one row whose name is edition-dependent
	const nameIdOf = (id: string) => (id === 'utilize' && system === '5e' ? 'useAnObject' : id);
	return ROWS.filter((r) => !r.system || r.system === system).map((r) => ({
		id: r.id,
		nameKey: `${ACTION_CATALOG}.${nameIdOf(r.id)}`,
		nameWord: { catalog: ACTION_CATALOG, id: nameIdOf(r.id) },
		hint: r.skill ? signed(sk(r.skill)) : '',
		descKey: `combat.action.${r.id}Desc`,
		markerKey: MARKER[r.marker],
		cost: r.marker === 'free' ? ACTION_COST.free : ACTION_COST.action,
		byDefault: r.byDefault ?? ACTION_DEFAULT.shown,
		...(r.verbs ? { verbs: r.verbs } : {}),
		...(r.skill
			? { roll: [`combat.action.${r.id}Roll`, sk(r.skill)] as [string, number], skill: r.skill }
			: {}),
	}));
}

/** Named views of the actions list, for a player who reaches for four of the twelve. Each WRITES the
 *  panel's eyes (`ui.actionsHidden`, ui.md ▸ rule 14) rather than filtering past them, so a preset
 *  reads back in the same eyes a player toggles by hand and undoing it is the same click. The sets
 *  are a UI grouping by how a character tends to fight, not a rule: every action stays one eye away. */
export const ACTION_PRESET = {
	all: 'all',
	core: 'core',
	melee: 'melee',
	stealth: 'stealth',
	support: 'support',
	classFeatures: 'classFeatures',
} as const;
export type ActionPreset = (typeof ACTION_PRESET)[keyof typeof ACTION_PRESET];

const CORE_ACTIONS = ['attack', 'dash', 'disengage', 'dodge'];
const PRESET_SHOWS: Record<Exclude<ActionPreset, 'all'>, readonly string[]> = {
	core: CORE_ACTIONS,
	melee: [...CORE_ACTIONS, 'grapple', 'shove'],
	stealth: [...CORE_ACTIONS, 'hide', 'search', 'study'],
	support: [...CORE_ACTIONS, 'help', 'ready'],
	// none of the standard twelve: what is left on the panel is what the character's features grant
	classFeatures: [],
};

/** The hidden list a preset writes: every action of this character's list the preset does not show. */
export function actionsHiddenBy(
	actions: readonly Pick<StandardAction, 'id' | 'byDefault'>[],
	preset: ActionPreset,
): string[] {
	if (preset === ACTION_PRESET.all) return [];
	const shows = PRESET_SHOWS[preset];
	return actions
		.filter((a) => a.byDefault === ACTION_DEFAULT.shown && !shows.includes(a.id))
		.map((a) => a.id);
}

/** Is this action off the panel: hidden by the player, or hidden by default and not yet opened. */
export function isActionHidden(
	action: Pick<StandardAction, 'id' | 'byDefault'>,
	ui: { actionsHidden: readonly string[]; actionsShown: readonly string[] },
): boolean {
	return action.byDefault === ACTION_DEFAULT.hidden
		? !ui.actionsShown.includes(action.id)
		: ui.actionsHidden.includes(action.id);
}
