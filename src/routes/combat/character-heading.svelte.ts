/*
 * Who the character is, as the head of the sheet says it: classes, species, and whether a level is still
 * to be gained.
 */
import { app } from '#lib/stores/app.svelte.ts';
import { localizedName } from '#lib/content/detail.ts';
import { MAX_CHARACTER_LEVEL } from '#lib/build/rules.ts';
import type { CombatVM } from './combat-view-model.svelte';

/** What this needs of the view-model around it, picked off the class so the two cannot drift apart. */
export type CharacterHeadingHost = Pick<CombatVM, 'character' | 'graph' | 'sheet'>;

export class CharacterHeading {
	constructor(private host: () => CharacterHeadingHost) {}

	className = $derived.by(() => {
		const { character, graph } = this.host();
		if (!character || !graph) return '';
		const classes = character.build.classes;
		if (classes.length === 0) return `Level ${this.host().sheet?.level ?? ''}`;
		// multiclass renders every class ("Wizard 2 / Fighter 3"), not just classes[0]
		return classes
			.map((c) => {
				const row = graph.get(c.class);
				return row ? `${localizedName(row, app.activeLocale)} ${c.level}` : `Level ${c.level}`;
			})
			.join(' / ');
	});
	speciesName = $derived.by(() => {
		const { character, graph } = this.host();
		const row = character?.build.species ? graph?.get(character.build.species) : undefined;
		return row ? localizedName(row, app.activeLocale) : '';
	});

	/** Total character level across all classes. */
	totalLevel = $derived.by(
		() => this.host().character?.build.classes.reduce((n, c) => n + c.level, 0) ?? 0,
	);
	/** Can still gain a level — what decides whether the sheet offers the control at all. */
	canLevelUp = $derived.by(
		() =>
			this.totalLevel < MAX_CHARACTER_LEVEL &&
			(this.host().character?.build.classes.length ?? 0) > 0,
	);
}
