/*
 * The spells as the panel lists them: grouped the way the player picked, counted against each class's
 * prepared number, and what blocks casting any of them.
 */
import { app } from '#lib/stores/app.svelte.ts';
import {
	GROUP_MODES,
	type GroupMode,
	buildSpellGroups,
	preparedTalliesOf,
} from '#lib/combat/helpers.ts';
import type { CombatVM } from './combat-view-model.svelte';

/** What this needs of the view-model around it, picked off the class so the two cannot drift apart. */
export type SpellListHost = Pick<CombatVM, 'character' | 'graph' | 'sheet'>;

export class SpellList {
	constructor(private host: () => SpellListHost) {}

	spellGroupBy = $state<GroupMode>('level');
	/** The catalog KEY for how the spell list is grouped — the panel header words it. */
	groupByLabel = $derived(`combat.spells.groupBy.${this.spellGroupBy}`);
	cycleGroupBy = () =>
		(this.spellGroupBy =
			GROUP_MODES[(GROUP_MODES.indexOf(this.spellGroupBy) + 1) % GROUP_MODES.length] ?? 'level');

	spellGroups = $derived.by(() => {
		const { character, graph, sheet } = this.host();
		if (!character || !graph) return [];
		return buildSpellGroups({
			character,
			sheet,
			graph,
			groupBy: this.spellGroupBy,
			hidden: character.ui.spellsHidden,
			locale: app.activeLocale,
		});
	});
	// B9: worn non-proficient armor blocks spellcasting (RAW rule-block). Surfaced on the spells panel.
	armorBlock = $derived.by(() => this.host().sheet?.spellcasting.armorBlock);
	// A18-tail: per-class prepared accounting (each prepared spell attributed to the class that grants
	// it). Drives the header (via PreparedCaps); the toggle gate uses canTogglePreparedFor directly.
	preparedTallies = $derived.by(() =>
		preparedTalliesOf(this.host().character, this.host().sheet, this.host().graph),
	);
	// in a form that cannot cast, the Spells panel says so — the same kind of block as the armor one
	formBlock = $derived.by(() => this.host().sheet?.spellcasting.formBlock);
}
