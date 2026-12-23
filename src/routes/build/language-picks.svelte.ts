/*
 * The languages the character speaks: what the edition, the species and the classes' features give, how
 * many more are theirs to choose, and the picks. Strict stops at that number; Free takes any and may drop a
 * given one.
 */
import { toast } from '#lib/toast/toast.ts';
import { t } from '#lib/i18n/index.ts';
import {
	languagesStillToChoose,
	NO_FEATURE_LANGUAGES,
	spokenLanguages,
} from '#lib/character/features.ts';
import { isStrictIn } from '#lib/character/rule-enforcement.ts';
import type { BuildVM } from './build-view-model.svelte';

/** What this needs of the view-model around it, picked off the class so the two cannot drift apart. */
export type LanguagePicksHost = Pick<BuildVM, 'draft' | 'graph' | 'origin'>;

export class LanguagePicks {
	constructor(private host: () => LanguagePicksHost) {}

	/** Free takes off a language the rules give; Strict offers no more than the rules leave to choose. */
	toggleLanguage = (ref: string) => {
		const { selectedLanguages, droppedLanguages } = this.host().draft;
		const strict = isStrictIn(this.host().draft, 'languages');
		const flipped = (list: string[]) =>
			list.includes(ref) ? list.filter((x) => x !== ref) : [...list, ref];
		if (this.languagesGranted.granted.some((g) => g.row.effectiveId === ref)) {
			if (!strict) this.host().draft.droppedLanguages = flipped(droppedLanguages);
			return;
		}
		if (this.languagesFull && !selectedLanguages.includes(ref)) {
			toast(
				t('build.notice.strictCapFull', {
					who: '',
					what: t('build.notice.capLanguages'),
					cap: this.languagesGranted.choices,
				}),
			);
			return;
		}
		this.host().draft.selectedLanguages = flipped(selectedLanguages);
	};

	/** What the character speaks without picking it — the edition's rule, the species, the classes'
	 *  features (Druidic, Thieves' Cant) — and how many more are theirs to choose. */
	languagesGranted = $derived.by(() => {
		const { graph, draft, origin } = this.host();
		return graph
			? spokenLanguages(graph, draft, {
					species: origin.speciesRow,
					speciesOption: origin.speciesOptionRow,
					background: origin.backgroundRow,
				})
			: NO_FEATURE_LANGUAGES;
	});
	languagesOwed = $derived.by(() =>
		languagesStillToChoose(this.languagesGranted, this.host().draft.selectedLanguages),
	);
	/** Strict has no choice of a language left to give. */
	languagesFull = $derived.by(
		() => isStrictIn(this.host().draft, 'languages') && this.languagesOwed === 0,
	);
	/** Is this granted language taken off? Strict gives back what the rules give. */
	isLanguageDropped = (ref: string): boolean =>
		!isStrictIn(this.host().draft, 'languages') && this.host().draft.droppedLanguages.includes(ref);
}
