/*
 * The spells a feat teaches by CHOICE (Magic Initiate: a list, an ability, and N spells), per slot that
 * holds one.
 */
import type { LoadedRow } from '#lib/content/loader.ts';
import type { Ability } from '#lib/rules/core.ts';
import { halfFeatAbilities } from '#lib/build/derive.ts';
import { featSpellGrants, type FeatSpellGrant } from '#lib/character/spellcasting.ts';
import { splitList } from '#lib/content/schemas.ts';
import { ORIGIN_SLOT_KEY, type FeatSpellChoice } from './draft';
import { ASI, rowOfType } from './rows';
import type { FeatSlots, FeatsHost } from './feat-slots.svelte';

export class FeatSpellChoices {
	constructor(
		private host: () => FeatsHost,
		private feats: FeatSlots,
	) {}

	// --- §D spell choice-grant (Magic Initiate: a list, an ability, and N spells) ------
	// The feat asks TWO questions here and the rest in the Spells pane: once a list is chosen the feat
	// is a caster profile of its own (`character/spellcasting.ts`), so the ordinary picker offers its
	// spells under its own caps. Data-driven off `spell_choice*`, so a homebrew feat of this shape
	// works with no feat id anywhere in the code.
	/** Does this feat REF teach spells at all? */
	featSpellGrantsOf = (ref: string | null): FeatSpellGrant[] => {
		if (!ref || ref === ASI) return [];
		return featSpellGrants(rowOfType(this.host().graph?.get(ref), 'feat')?.data.spell_choice);
	};
	/**
	 * The class spell LISTS a feat may draw from, as rows — so the pane shows each list's own name in
	 * the player's language rather than a bare id. Scoped to the draft's edition.
	 *
	 * A background that grants the feat PINS the list ("Magic Initiate (Cleric)" — Acolyte), so there
	 * is one row and no question. The pin lives in the background's own column, never in a rule about
	 * which feat it is.
	 */
	featSpellListsFor = (key: string): LoadedRow[] => {
		const ref = this.feats.featRefFor(key);
		if (!ref || ref === ASI) return [];
		const spec = rowOfType(this.host().graph?.get(ref), 'feat')?.data.spell_choice_lists;
		const pinned =
			key === ORIGIN_SLOT_KEY
				? this.host().origin.backgroundRow?.data.origin_feat_spell_list
				: undefined;
		const wanted = pinned ? [pinned] : splitList(spec);
		// all three columns or none: without an ability there is nothing to cast these spells WITH, and
		// picking one for the author would be inventing the rule. The shipped rows are pinned by
		// `feats_content.test.ts`; this is what a half-written homebrew row gets.
		if (!wanted.length || !this.featSpellAbilitiesFor(key).length) return [];
		const classes = this.host().graph?.list('class', { system: this.host().draft.system }) ?? [];
		return wanted.flatMap((id) => classes.filter((c) => c.id === id));
	};
	/** The abilities offered as the casting ability for a feat's spells (`spell_choice_ability`). */
	featSpellAbilitiesFor = (key: string): Ability[] => {
		const ref = this.feats.featRefFor(key);
		if (!ref || ref === ASI) return [];
		return halfFeatAbilities(
			rowOfType(this.host().graph?.get(ref), 'feat')?.data.spell_choice_ability,
		);
	};
	featSpellChoiceFor = (key: string): FeatSpellChoice | undefined =>
		this.host().draft.slotFeatSpells[key];
	/** Choosing the list also settles the ability if the feat offers exactly one — a question with one
	 *  answer is not a question. */
	setFeatSpellList = (key: string, list: string) => {
		const current = this.featSpellChoiceFor(key);
		const abilities = this.featSpellAbilitiesFor(key);
		const ability = current?.ability ?? abilities[0];
		if (!ability) return;
		const spells = current?.list === list ? current.spells : [];
		this.host().draft.slotFeatSpells = {
			...this.host().draft.slotFeatSpells,
			[key]: { list, ability, ...(spells ? { spells: [...spells] } : {}) },
		};
	};
	/** Picking the ability settles the LIST too when only one is on offer — a background's pinned list
	 *  is not a question, and making the player tap a lone chip to confirm it is a trip for nothing. */
	setFeatSpellAbility = (key: string, ability: Ability) => {
		const current = this.featSpellChoiceFor(key);
		const list = current?.list ?? this.featSpellListsFor(key)[0]?.id;
		if (!list) return;
		const spells = current ? current.spells : [];
		this.host().draft.slotFeatSpells = {
			...this.host().draft.slotFeatSpells,
			[key]: { list, ability, ...(spells ? { spells: [...spells] } : {}) },
		};
	};
	/** RAW for a repeatable spell feat: a second Magic Initiate must name a DIFFERENT list. Strict
	 *  blocks the duplicate; Free allows it, like every other cap in the builder. */
	featSpellListTakenElsewhere = (key: string, list: string): boolean => {
		const ref = this.feats.featRefFor(key);
		return Object.entries(this.host().draft.slotFeatSpells).some(
			([k, choice]) => k !== key && choice.list === list && this.feats.featRefFor(k) === ref,
		);
	};
	/** Every answered §D feat, flattened for `build.featSpells` — the derive's view of them. A slot
	 *  whose feat no longer teaches spells drops out here rather than lingering in the character. */
	featSpellPicks = $derived.by<(FeatSpellChoice & { feat: string; key: string })[]>(() => {
		const keys = [...this.feats.choiceKeys, ORIGIN_SLOT_KEY];
		return keys.flatMap((key) => {
			const ref = this.feats.featRefFor(key);
			const choice = this.host().draft.slotFeatSpells[key];
			if (!ref || !choice || !this.featSpellGrantsOf(ref).length) return [];
			return [
				{
					feat: ref,
					key,
					list: choice.list,
					ability: choice.ability,
					...(choice.spells ? { spells: [...choice.spells] } : {}),
				},
			];
		});
	});
}
