/*
 * The tools the character is trained with: the background's and the classes' grants, the choices a class
 * taken later asks for, and the player's own picks.
 */
import { multiclassToolGrants } from '#lib/character/granted-proficiency.ts';
import { parseItemTags } from '#lib/content/item-tags.ts';
import { splitList, TOOL_ITEM_CATEGORY } from '#lib/content/schemas.ts';
import { rowOfType } from './rows';
import type { BuildVM } from './build-view-model.svelte';

/** What this needs of the view-model around it, picked off the class so the two cannot drift apart. */
export type ToolPicksHost = Pick<
	BuildVM,
	'draft' | 'feats' | 'graph' | 'itemList' | 'origin' | 'row'
>;

export class ToolPicks {
	constructor(private host: () => ToolPicksHost) {}

	toggleTool = (id: string) => {
		// granted by the background or by a feat's choice: locked on, and un-picked where it was picked
		if (
			this.classTools.includes(id) ||
			this.backgroundTools.includes(id) ||
			this.host().feats.proficiencies.featToolPicks.includes(id)
		)
			return;
		this.host().draft.selectedTools = this.host().draft.selectedTools.includes(id)
			? this.host().draft.selectedTools.filter((x) => x !== id)
			: [...this.host().draft.selectedTools, id];
	};
	/** The tools a proficiency can be taken in — items, filtered to the one category that has a
	 *  check behind it, so the pane lists trades and not the whole equipment table. */
	toolList = $derived.by(() =>
		this.host().itemList.filter((r) => r.data.category === TOOL_ITEM_CATEGORY),
	);
	/** Tools the background grants outright — always proficient, never a pick, exactly like the
	 *  skills beside them in the same row. */
	backgroundTools = $derived.by(() => splitList(this.host().origin.backgroundRow?.data.tools));
	classGrantedTools = $derived.by(() =>
		multiclassToolGrants(
			this.host().draft.classes.map((entry) => entry.classId),
			this.host().graph,
		),
	);
	activeClassToolPicks = $derived.by(() =>
		Object.fromEntries(
			this.host()
				.draft.classes.slice(1)
				.flatMap(({ classId }) => {
					const picks = classId ? this.host().draft.classToolPicks[classId] : undefined;
					return classId && picks?.some(Boolean) ? [[classId, picks]] : [];
				}),
		),
	);
	classTools = $derived([
		...this.classGrantedTools,
		...Object.values(this.activeClassToolPicks).flat().filter(Boolean),
	]);
	classToolSlots = $derived.by(() =>
		this.host()
			.draft.classes.slice(1)
			.flatMap(({ classId }) => {
				const row = rowOfType(this.host().row(classId), 'class');
				if (!row) return [];
				return splitList(row.data.multiclass_tool_choices).map((tag, index) => {
					const picked = this.activeClassToolPicks[row.effectiveId]?.[index] ?? '';
					const options = this.toolList.filter(
						(tool) =>
							tool.id !== tag &&
							parseItemTags(tool.data.tags).has(tag) &&
							(tool.id === picked ||
								(!this.ownedTools.includes(tool.id) &&
									!this.host().feats.proficiencies.featToolPicks.includes(tool.id))),
					);
					return { row, index, picked, options };
				});
			}),
	);
	setClassTool = (ref: string, index: number, id: string) => {
		const slot = this.classToolSlots.find(
			(slot) => slot.row.effectiveId === ref && slot.index === index,
		);
		if (!slot || (id && !slot.options.some((tool) => tool.id === id))) return;
		const picks = [...(this.host().draft.classToolPicks[ref] ?? [])];
		while (picks.length <= index) picks.push('');
		picks[index] = id;
		this.host().draft.classToolPicks[ref] = picks;
	};
	/** The tools this character holds apart from any feat's choice — what such a choice must not
	 *  spend a pick on again. */
	ownedTools = $derived.by(() => [
		...new Set([...this.backgroundTools, ...this.host().draft.selectedTools, ...this.classTools]),
	]);
}
