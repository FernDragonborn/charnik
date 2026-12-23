/*
 * A monster as the article shows it: the stat block.
 */
import type { LoadedRowOf } from '#lib/content/loader.ts';
import { signed, titleCase } from '#lib/util/format.ts';
import { ABILITY_IDS, abilityModifier } from '#lib/rules/core.ts';
import type { RowColumn } from '#lib/content/schemas.ts';
import { cellText } from './prose';
import type { Said } from '#lib/util/say.ts';
import { fieldLabel, meaningful, type MetaCell } from './detail-cells';

export interface AbilityScore {
	/** The ability id (`str`) — `abilityShortLabel` gives it the reader's word for it. */
	ab: string;
	score: number;
	mod: string; // "+5" / "−1"
	save?: string; // "+6" (monster saving throw), when present
}

/** A monster stat block (the two-table "C" layout), built when type === 'monster'. */
export interface MonsterModel {
	type: Said[]; // eyebrow, e.g. "Huge" + "Dragon (metallic)"
	edition: string; // "5.5e"
	cr: string;
	ac: string;
	initiative: string;
	hp: string;
	hpFormula: string; // "16d12 + 80" — for the dice roller
	speed: string;
	abilities: AbilityScore[];
	hasSaves: boolean; // any save differs from its mod → show the save column
	band: MetaCell[]; // Senses / Skills / Languages / Gear
	defenses: MetaCell[]; // Resistances / Immunities / Vulnerabilities (accent)
}

/** Build the dedicated monster stat block (vitals + abilities/saves + a derived band). */
export function buildMonster(row: LoadedRowOf<'monster'>): MonsterModel {
	const d = row.data;
	const s = (k: RowColumn<'monster'>) => (d[k] == null || d[k] === '' ? '' : String(d[k]));
	const abilities: AbilityScore[] = ABILITY_IDS.map((a) => {
		const score = Number(d[a]);
		const raw = d[`${a}_save`];
		const save = raw == null ? undefined : Number(raw);
		return {
			ab: a,
			score,
			mod: signed(abilityModifier(score)),
			...(save == null ? {} : { save: signed(save) }),
		};
	});
	const hasSaves = ABILITY_IDS.some((a) => {
		const raw = d[`${a}_save`];
		return raw != null && Number(raw) !== Math.floor((Number(d[a]) - 10) / 2);
	});
	const pair = (key: RowColumn<'monster'>): MetaCell[] =>
		meaningful(d[key]) ? [[fieldLabel(key), cellText(d[key])]] : [];
	return {
		// a size is a closed vocabulary the app already names; a creature type is the row's own word
		type: [
			d.size ? { key: `creatureSize.${String(d.size)}`, fallback: titleCase(String(d.size)) } : '',
			d.creature_type ? titleCase(String(d.creature_type)) : '',
		].filter(Boolean),
		edition: (Array.isArray(d.systems) ? d.systems : [d.systems]).filter(Boolean).join('/'),
		cr: s('cr'),
		ac: s('ac'),
		initiative: s('initiative'),
		hp: s('hp'),
		hpFormula: s('hp_formula'),
		speed: s('speed'),
		abilities,
		hasSaves,
		band: [...pair('senses'), ...pair('skills'), ...pair('languages'), ...pair('gear')],
		defenses: [
			...pair('resistances'),
			...pair('immunities'),
			...pair('condition_immunities'),
			...pair('vulnerabilities'),
		],
	};
}
