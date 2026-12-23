/*
 * Weapon mastery: which KINDS of weapon this character has drilled (MASTERY-HALF).
 *
 * The weapon half has always been data — every 2024 weapon carries its one `mastery:<name>` tag — and
 * nothing read it, because RAW the property does nothing until a feature unlocks that kind of weapon
 * for you. This is that feature: a capped pick over the weapons you are proficient with, its count
 * read off the class's own `mastery_slots` ladder.
 *
 * 2014 has no such rule, ships no `mastery_slots` and no `mastery:` tag, so the cap is 0 there and
 * every surface that asks about mastery gets nothing rather than a 5.5e idea leaking into it.
 */
import { masteryBudget, masteryWeaponTags } from '#lib/build/derive.ts';
import { weaponProfGrants } from '#lib/combat/attacks.ts';
import { isWeaponProficient } from '#lib/rules/proficiency.ts';
import { ITEM_TAG, parseItemTags, weaponCategoryOf } from '#lib/content/item-tags.ts';
import type { LoadedRowByType } from '#lib/content/loader.ts';
import { weaponPropertyRows, type WeaponPropertyRow } from '#lib/content/weapon-properties.ts';
import { toggleCapped } from './draft';
import { localizedName } from '#lib/content/detail.ts';
import { app } from '#lib/stores/app.svelte.ts';
import type { BuildVM } from './build-view-model.svelte';

/** What the picker needs from the build view-model around it. `import type` is erased, so picking the
 *  shape off the class costs no runtime cycle and cannot drift from it. */
export type MasteryPicksHost = Pick<BuildVM, 'draft' | 'graph' | 'sheet'>;

export class MasteryPicks {
	/* The host arrives as an ACCESSOR: a `$derived` field initialiser runs before a constructor
	   parameter property is assigned. */
	constructor(private host: () => MasteryPicksHost) {}

	/** How many weapon kinds the drafted classes have unlocked. 0 → the character has no such rule. */
	cap = $derived.by(() => {
		const graph = this.host().graph;
		return graph ? masteryBudget(this.host().draft.classes, graph, this.host().draft.system) : 0;
	});

	/** The weapons that HAVE a mastery property, that this character is proficient with, and that a
	 *  grant's own limit admits — what RAW asks for ("kinds of weapons of your choice with which you
	 *  have proficiency"; the 5.5e Barbarian's "Melee weapons"). */
	options = $derived.by<LoadedRowByType<'item'>[]>(() => {
		const { graph, sheet } = this.host();
		if (!graph || !sheet || this.cap === 0) return [];
		// the DRAFT's classes, not the assembled character's: assembling reads this picker's own picks,
		// and a question about what may be picked must not depend on the answer
		const classes = this.host().draft.classes.flatMap((c) =>
			c.classId ? [{ class: c.classId }] : [],
		);
		const grants = weaponProfGrants(classes, sheet.facts, graph);
		// shortcut: every grant shares one cap, so a multiclass Barbarian/Fighter may spend all its picks
		// on what the Fighter's grant alone admits; a cap per grant is the upgrade when a table asks
		const asked = masteryWeaponTags(this.host().draft.classes, graph, this.host().draft.system);
		return graph
			.list('item', { system: this.host().draft.system })
			.filter((row) => {
				if (row.data.category !== 'weapon') return false;
				const tags = parseItemTags(row.data.tags);
				if (!tags.get(ITEM_TAG.mastery)) return false;
				if (!asked.some((wanted) => wanted.every((tag) => tags.has(tag)))) return false;
				return isWeaponProficient(grants, weaponCategoryOf(tags), row.data.id);
			})
			.sort((a, b) =>
				localizedName(a, app.activeLocale).localeCompare(
					localizedName(b, app.activeLocale),
					app.activeLocale,
				),
			);
	});

	/** The picks, trimmed to what the character still unlocks — dropping a class level must not leave
	 *  the surplus behind, the same way every other capped picker here behaves. */
	picks = $derived.by(() => this.host().draft.masteries.slice(0, this.cap));

	/** The mastery property one weapon id carries (`vex`), or '' — the weapon half of the fact. */
	propertyOf = (weaponId: string): string => {
		const row = this.options.find((r) => r.data.id === weaponId);
		return row ? (parseItemTags(row.data.tags).get(ITEM_TAG.mastery) ?? '') : '';
	};

	/** The rows that say what each property does, by its word. */
	private propertyRows = $derived.by(() => {
		const graph = this.host().graph;
		return graph ? weaponPropertyRows(graph, this.host().draft.system) : new Map();
	});
	/** The row describing one weapon's mastery property, when a pack has one. */
	propertyRowOf = (weaponId: string): WeaponPropertyRow | undefined =>
		this.propertyRows.get(this.propertyOf(weaponId));

	/** Toggle a weapon kind. Capped like every other capped picker here: at the cap a click REPLACES
	 *  the oldest, because nothing on screen says to un-pick first (ui.md §10). */
	toggle = (weaponId: string) => {
		this.host().draft.masteries = toggleCapped(this.host().draft.masteries, weaponId, this.cap);
	};
}
