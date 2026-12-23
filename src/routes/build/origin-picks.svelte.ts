/*
 * Where the character comes from: the species, its sub-option (a subrace, a lineage), the background, and
 * what a species then asks — the ability its spells are cast with, a cantrip from its list.
 */
import { FALLBACK_LOCALE, t } from '#lib/i18n/index.ts';
import { content } from '#lib/content/store.svelte.ts';
import { originCantripOptions } from '#lib/character/species-spells.ts';
import { app } from '#lib/stores/app.svelte.ts';
import { rowName, rowOfType } from './rows';
import { setBackground } from './starting-kit';
import type { BuildVM } from './build-view-model.svelte';

/** What this needs of the view-model around it, picked off the class so the two cannot drift apart. */
export type OriginPicksHost = Pick<BuildVM, 'draft' | 'list' | 'row'>;

export class OriginPicks {
	constructor(private host: () => OriginPicksHost) {}

	speciesRow = $derived.by(() =>
		rowOfType(this.host().row(this.host().draft.speciesId), 'species'),
	);
	backgroundRow = $derived.by(() =>
		rowOfType(this.host().row(this.host().draft.backgroundId), 'background'),
	);

	/** Sub-options (subrace / lineage) for the chosen species, in the draft's edition. */
	speciesOptions = $derived.by(() => {
		const sp = this.speciesRow;
		if (!sp) return [];
		return this.host()
			.list('species_option')
			.filter((r) => String(r.data.species_id) === String(sp.id));
	});
	speciesOptionRow = $derived.by(() =>
		rowOfType(this.host().row(this.host().draft.speciesOptionId), 'species_option'),
	);
	speciesSpellAbilities = $derived(
		this.speciesOptionRow?.data.spell_abilities ?? this.speciesRow?.data.spell_abilities ?? [],
	);
	/** The cantrips the origin lets the player choose from (2014 High Elf), by display name. */
	speciesCantripOptions = $derived.by(() => {
		const graph = content.graph;
		const rows = [this.speciesRow, this.speciesOptionRow].filter((row) => row !== undefined);
		return graph
			? originCantripOptions(rows, this.host().draft.system, graph).sort((a, b) =>
					rowName(a).localeCompare(rowName(b)),
				)
			: [];
	});
	/** The CONTENT's own word for this choice ("Subrace" 2014, "Elven Lineage" 2024), in the reader's
	 *  language: its own `option_label_<locale>` cell, the English cell for an English reader, else
	 *  the catalog's word for the option's kind, so a Ukrainian page does not head a pick in English. */
	speciesOptionLabel = $derived.by(() => {
		const data = this.speciesOptions[0]?.data;
		if (!data) return t('build.spec.lineageFallback');
		const locale = app.activeLocale;
		const cells: Record<string, unknown> = data;
		const own = cells[`option_label_${locale}`];
		if (typeof own === 'string' && own) return own;
		if (data.option_label && locale === FALLBACK_LOCALE) return data.option_label;
		return t(`speciesOptionKind.${data.kind}`);
	});
	/** Pick a species; clears the now-stale sub-option + free-boost choices. */
	pickSpecies = (id: string | null) => {
		this.host().draft.speciesId = id;
		this.host().draft.speciesOptionId = null;
		this.host().draft.speciesSpellAbility = null;
		this.host().draft.speciesCantrip = null;
		this.host().draft.speciesBoostPicks = [];
	};
	pickBackground = (id: string | null) => setBackground(this.host().draft, id);

	/** The species' casting answers, each kept only while the origin still asks it: a cantrip from
	 *  its list, and an ability from its own (the first when none was picked). */
	speciesCastingAnswers = $derived.by(() => {
		const { speciesCantrip, speciesSpellAbility } = this.host().draft;
		const cantripAsked = this.speciesCantripOptions.some((s) => s.effectiveId === speciesCantrip);
		return {
			speciesCantrip: cantripAsked ? (speciesCantrip ?? undefined) : undefined,
			speciesSpellAbility:
				speciesSpellAbility && this.speciesSpellAbilities.includes(speciesSpellAbility)
					? speciesSpellAbility
					: this.speciesSpellAbilities[0],
		};
	});
}
