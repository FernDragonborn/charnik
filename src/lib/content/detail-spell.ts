/*
 * A spell as the article shows it: the effect block and the casting cells.
 */
import type { LoadedRowOf } from '#lib/content/loader.ts';
import { titleCase } from '#lib/util/format.ts';
import type { SaidText } from '#lib/util/say.ts';
import { fieldLabel, type MetaCell, withMetric } from './detail-cells';
import { localizedCell } from './prose';

/** A spell article (the "strip" layout: fixed-size effect block + casting cells). */
export interface SpellModel {
	edition: string;
	ritual: boolean;
	concentration: boolean;
	resChip: 'hit' | 'save' | 'auto' | 'util'; // reuse the spell-list resolution pill colours
	resLabel: SaidText; // "DEX save" | "Attack roll" | "Automatic" | "Utility"
	dice: string; // "8d6" | "2d4" | "" (utility → grey "No roll")
	dmgType: string; // "fire" | "healing" | ""
	cells: MetaCell[]; // Casting / Range / Duration / Components
	classes: string; // raw `classes` column (fallback when the access index isn't supplied)
	/** Classes that can take the spell, from the reverse UNION access index (inline ∪ spell_lists),
	 *  with provenance — `homebrew` = granted class-side (via spell_lists), not on the spell row. */
	availableTo?: { name: string; homebrew: boolean }[];
	higherLevel: string;
	material: string;
}

type SpellData = LoadedRowOf<'spell'>['data'];

/** resolution → the short chip label (fallback "util"). */
const RES_CHIP: Record<string, SpellModel['resChip']> = {
	attack: 'hit',
	save: 'save',
	auto: 'auto',
};

/** resolution → the full label; a save shows its ability, through the key that already names it. */
function resolutionLabel(res: string, saveAbility: string): SaidText {
	if (res === 'save') return { key: `combat.roll.save.${saveAbility.toLowerCase()}` };
	return { key: `spellResolution.${res === 'attack' || res === 'auto' ? res : 'utility'}` };
}

/** A spell's damage/heal dice + type, from the `damage` column ("8d6 fire") and nowhere else. Empty
 *  when the column is: a healing spell that never declares its die shows none, rather than the first
 *  die its prose happens to mention. */
function spellDamage(d: SpellData): { dice: string; dmgType: string } {
	const dm = (d.damage ?? '').match(/(\d+d\d+(?:\s*[+-]\s*\d+)?)\s*(.*)/);
	if (!dm) return { dice: '', dmgType: '' };
	return { dice: (dm[1] ?? '').replace(/\s/g, ''), dmgType: (dm[2] ?? '').trim() };
}

export function buildSpell(
	row: LoadedRowOf<'spell'>,
	availableTo?: SpellModel['availableTo'],
	locale = 'en',
): SpellModel {
	const d = row.data;
	const res = d.resolution ?? 'none';
	const { dice, dmgType } = spellDamage(d);
	const components = (d.components ?? '').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
	const conc = d.concentration ?? false;
	return {
		edition: (Array.isArray(d.systems) ? d.systems : [d.systems]).filter(Boolean).join('/'),
		ritual: d.ritual ?? false,
		concentration: conc,
		resChip: RES_CHIP[res] ?? 'util',
		resLabel: resolutionLabel(res, d.save_ability ?? ''),
		dice,
		dmgType,
		cells: (
			[
				[fieldLabel('casting_time'), d.casting_time ?? ''],
				[fieldLabel('range'), withMetric(d.range ?? '')],
				[
					fieldLabel('duration'),
					conc && !/concentration/i.test(d.duration ?? '')
						? {
								key: 'contentValue.concentrationFor',
								values: { duration: String(d.duration) },
								fallback: `Concentration · ${String(d.duration)}`,
							}
						: (d.duration ?? ''),
				],
				[fieldLabel('components'), components],
			] as MetaCell[]
		).filter(([, v]) => v),
		// the raw `classes` column: ids a pack wrote, so they are its words, not the app's
		classes: (d.classes ?? '')
			.split(',')
			.map((c) => titleCase(c.trim()))
			.filter(Boolean)
			.join(', '),
		...(availableTo ? { availableTo } : {}),
		higherLevel: localizedCell(d, 'higher_level', locale),
		material: localizedCell(d, 'material', locale),
	};
}
