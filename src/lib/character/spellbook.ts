import type { ContentGraph } from '../content/loader';
import {
	maxSpellLevel,
	slotCountsFor,
	type SlotTable,
	type SpellbookGrant,
} from '../rules/spellcasting';
import { activeClassFeatures, type ClassEntryLike } from './features';

export interface SpellbookCopyRate {
	school: string;
	percent: number;
	source: string;
}

/** Class features can add their own choices and change what it costs to copy a spell. */
export function spellbookBenefits(
	entry: ClassEntryLike,
	graph: ContentGraph,
	system: string,
	slots: SlotTable,
): { grants: SpellbookGrant[]; copyRates: SpellbookCopyRate[] } {
	const at = (level: number) => maxSpellLevel(slotCountsFor(slots, level));
	const grants: SpellbookGrant[] = [];
	const copyRates: SpellbookCopyRate[] = [];
	for (const feature of activeClassFeatures([entry], graph, system)) {
		const {
			spellbook_school: school,
			spellbook_bonus: count = 0,
			spellbook_bonus_max_level: cap,
			spellbook_bonus_per_tier: perTier = 0,
			spellbook_copy_percent: percent,
		} = feature.row.data;
		if (!school) continue;
		if (count > 0) {
			const maxLevel = Math.min(cap ?? at(feature.level), at(feature.level));
			if (maxLevel > 0) grants.push({ school, maxLevel, count });
		}
		if (perTier > 0) {
			for (let level = feature.level + 1; level <= entry.level; level++) {
				const maxLevel = at(level);
				if (maxLevel > at(level - 1)) grants.push({ school, maxLevel, count: perTier });
			}
		}
		if (percent !== undefined) copyRates.push({ school, percent, source: feature.row.effectiveId });
	}
	copyRates.sort((a, b) => a.percent - b.percent);
	return { grants, copyRates };
}
