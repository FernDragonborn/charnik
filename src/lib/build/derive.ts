/*
 * Pure, content-graph-aware build computations — the option/derivation logic the Build VM wraps in
 * `$derived`. Kept out of build/rules.ts (which stays "just numbers, no graph") and out of the VM
 * (which keeps only reactive wiring), so these are plain, unit-testable functions. No Svelte runes.
 */
import { countAtLevel, splitLadderQualifier } from '#lib/content/level-gate.ts';
import type { Ability } from '../rules/core';
import { ABILITIES } from '../character/schema';
import type { ContentGraph, LoadedRow, LoadedRowByType } from '../content/loader';
import type { CharacterSheet } from '../character/derive';
import { casterForSpell } from '../character/spell-attribution';
import { parseToken, splitGuard, EFFECT_KIND } from '../effects/token-parser';
import { ANY_OPTION } from '../content/schemas';
import { activeClassFeatures } from '../character/features';
import { SKILL_ABILITY } from '../character/skills';

/** The abilities a half-feat's +1 may be assigned to, from its `ability_choice` column: `any` → all
 *  six (Epic Boons), else the listed subset (`str,dex` → Grappler). Empty/absent → `[]` (not a
 *  half-feat). Order follows ABILITIES for a stable picker. Pure. */
export function halfFeatAbilities(spec: string | undefined): Ability[] {
	if (!spec) return [];
	const raw = spec.trim().toLowerCase();
	if (raw === ANY_OPTION) return [...ABILITIES];
	const wanted = new Set(raw.split(',').map((s) => s.trim()));
	return ABILITIES.filter((a) => wanted.has(a));
}

/** N4a: how many skill-expertise choices the drafted character has unlocked — the sum of each class's
 *  active features' `expertise_slots` (a `count@level` ladder resolved against that class's level, for
 *  the matching system and either a base feature or one under the chosen subclass). Mirrors the
 *  derive-gather feature gates. The builder caps expertise picks at this. Pure. */
export function expertiseBudget(
	classes: readonly DraftClassEntry[],
	graph: ContentGraph,
	system: string,
): number {
	let total = 0;
	for (const feature of activeClassFeatures(classes, graph, system)) {
		const spec = feature.row.data.expertise_slots;
		if (spec) total += countAtLevel(splitLadderQualifier(spec).ladder, feature.entry.level);
	}
	return total;
}

/** An empty list is an unrestricted slot. A qualifier lists eligible skill ids. */
export function featureSkillSlots(
	classes: readonly DraftClassEntry[],
	graph: ContentGraph,
	system: string,
	column: 'skill_slots' | 'expertise_slots',
): string[][] {
	return [...activeClassFeatures(classes, graph, system)].flatMap(({ row, entry }) => {
		const { ladder, tags } = splitLadderQualifier(row.data[column]);
		const count = Math.min(Object.keys(SKILL_ABILITY).length, countAtLevel(ladder, entry.level));
		return Array.from({ length: count }, () => tags);
	});
}

/** Assign each pick to its own eligible slot, reassigning earlier picks if they can switch. */
export function skillsFitSlots(picks: readonly string[], slots: readonly string[][]): boolean {
	if (picks.length > slots.length) return false;
	const assigned = new Map<number, string>();
	const fit = (skill: string, visited: Set<number>): boolean => {
		for (const [index, allowed] of slots.entries()) {
			if (visited.has(index) || (allowed.length && !allowed.includes(skill))) continue;
			visited.add(index);
			const previous = assigned.get(index);
			if (previous && !fit(previous, visited)) continue;
			assigned.set(index, skill);
			return true;
		}
		return false;
	};
	return picks.every((skill) => fit(skill, new Set()));
}

/** MASTERY-HALF: how many WEAPON KINDS the drafted character may use the mastery property of — the
 *  same sum over `mastery_slots` that `expertiseBudget` does over its own column. 0 in 5e, which has
 *  no such rule and ships no such value. Pure. */
export function masteryBudget(
	classes: readonly DraftClassEntry[],
	graph: ContentGraph,
	system: string,
): number {
	let total = 0;
	for (const feature of activeClassFeatures(classes, graph, system)) {
		const spec = feature.row.data.mastery_slots;
		if (spec) total += countAtLevel(splitLadderQualifier(spec).ladder, feature.entry.level);
	}
	return total;
}

/** The item tags each mastery grant the drafted character has unlocked asks of a weapon — one list
 *  per granting feature, `[]` for a grant open to every weapon (the 5.5e Barbarian's `|melee` is
 *  "Simple or Martial Melee weapons"). A weapon one list fits may be picked. Pure. */
export function masteryWeaponTags(
	classes: readonly DraftClassEntry[],
	graph: ContentGraph,
	system: string,
): string[][] {
	return [...activeClassFeatures(classes, graph, system)].flatMap((feature) => {
		const { ladder, tags } = splitLadderQualifier(feature.row.data.mastery_slots);
		return countAtLevel(ladder, feature.entry.level) > 0 ? [tags] : [];
	});
}

/** Parse a species free-choice ASI spec ("1x2" = +1 to 2 abilities) → `{amount, count}`, or null. */
export function parseSpeciesBoostChoice(raw: string): { amount: number; count: number } | null {
	const m = /^(\d+)x(\d+)$/.exec(raw.trim());
	return m ? { amount: Number(m[1]), count: Number(m[2]) } : null;
}

/** Abilities raised by a species/sub-option's FIXED ASI (its flat_bonus effects) — excluded from the
 *  free choice (5e Half-Elf's +1/+1 goes to two abilities OTHER than the +2 CHA). */
export function speciesFixedAbilities(rows: (LoadedRow | undefined)[]): Set<Ability> {
	const set = new Set<Ability>();
	for (const src of rows) {
		const effects = src && 'effects' in src.data ? src.data.effects : undefined;
		const eff = Array.isArray(effects) ? effects : [];
		for (const t of eff) {
			// strip an L2 guard first — a conditionally-granted ASI still OCCUPIES the ability for
			// the free-choice exclusion (a raw guarded token would parse as `unknown` and slip by)
			const p = parseToken(splitGuard(t).token);
			if (
				p.kind === EFFECT_KIND.flatBonus &&
				p.target &&
				(ABILITIES as readonly string[]).includes(p.target)
			)
				set.add(p.target as Ability);
		}
	}
	return set;
}

/** One per-slot ASI allocation (+2 to one ability, or +1 to two) → its ability-boost map. */
export function asiBoost(
	alloc: { shape: '2' | '1-1'; picks: Ability[] } | undefined,
): Partial<Record<Ability, number>> {
	if (!alloc) return {};
	const out: Partial<Record<Ability, number>> = {};
	if (alloc.shape === '2') {
		if (alloc.picks[0]) out[alloc.picks[0]] = 2;
	} else {
		for (const ab of alloc.picks.slice(0, 2)) out[ab] = (out[ab] ?? 0) + 1;
	}
	return out;
}

/** Build the per-caster-class spell picker: the pickable spell pool grouped by level, plus the
 *  cantrip/leveled counts already chosen. Strict shows only legally-pickable spells (class access +
 *  ≤ max spell level); Free lifts every gate. */
export interface SpellPickerInput {
	allSpells: LoadedRow[];
	sheet: CharacterSheet;
	graph: ContentGraph;
	strict: boolean;
	selectedSpells: string[];
}

export function buildSpellPicker({
	allSpells,
	sheet,
	graph,
	strict,
	selectedSpells,
}: SpellPickerInput) {
	const levelOf = (s: LoadedRow) => (s.type === 'spell' ? Number(s.data.level ?? 0) : 0);
	const chosenLevel = (id: string) => {
		const r = graph.get(id);
		return r?.type === 'spell' ? Number(r.data.level ?? 0) : 0;
	};
	return sheet.spellcasting.classes.map((profile) => {
		const access = new Set(profile.accessSpellIds);
		const pool = allSpells.filter((s) => {
			if (profile.innate) return access.has(s.effectiveId);
			if (!strict) return true;
			// class access gate — cantrips are on the class list too, so gate them the same way
			if (!access.has(s.effectiveId)) return false;
			return levelOf(s) <= profile.maxSpellLevel;
		});
		const byLevel = new Map<number, LoadedRow[]>();
		for (const s of pool) {
			const bucket = byLevel.get(levelOf(s)) ?? [];
			bucket.push(s);
			byLevel.set(levelOf(s), bucket);
		}
		// no label: a group is identified by its LEVEL, and the words for it live in the UI catalog
		const groups = [...byLevel.keys()]
			.sort((a, b) => a - b)
			.map((lvl) => ({ level: lvl, spells: byLevel.get(lvl) ?? [] }));
		// RV1: attribute each CHOSEN spell to ONE caster class via `casterForSpell` — the SAME rule the
		// play sheet uses for prepared tallies — so a dual-list spell counts against ONE class's cap
		// (identically at build + play time), not against every class whose list happens to include it.
		// a spell a feature grants is had, never chosen, and charged to no cap
		const classSheet = {
			spellcasting: {
				classes: sheet.spellcasting.classes.filter((entry) => entry.chosenSpells === undefined),
			},
		};
		const chosenForThisClass =
			profile.chosenSpells ??
			selectedSpells.filter(
				(id) =>
					!profile.grantedSpells.includes(id) &&
					casterForSpell(classSheet, id)?.classId === profile.classId,
			);
		const cantripsChosen = chosenForThisClass.filter((id) => chosenLevel(id) === 0).length;
		const book = profile.spellbook;
		const leveledChosen = book
			? book.entries.filter(
					(entry) =>
						entry.prepared && !entry.alwaysPrepared && !profile.grantedSpells.includes(entry.spell),
				).length
			: chosenForThisClass.filter((id) => chosenLevel(id) > 0).length;
		const bookCounts = book
			? {
					cap: book.grants.reduce((total, grant) => total + grant.count, 0),
					learned: book.entries.filter((entry) => !entry.spellbook?.copied).length,
				}
			: null;
		// Strict narrows the pool, never the draft: a pick made in Free that Strict would not offer is
		// still had, so it is listed apart — said, and one press from being let go — rather than hidden
		const pooled = new Set(pool.map((s) => s.effectiveId));
		const outsideRules = chosenForThisClass
			.filter((id) => !pooled.has(id))
			.map((id) => graph.get(id))
			.filter((row): row is LoadedRow => row?.type === 'spell');
		return { profile, groups, outsideRules, cantripsChosen, leveledChosen, bookCounts };
	});
}

/** A class row as the draft holds it, pre-resolution (ids nullable while the user is still choosing).
 *  Named once because four helpers here take the same shape. */
export interface DraftClassEntry {
	classId: string | null;
	subclassId: string | null;
	level: number;
}

/**
 * Class rows that have reached the level their subclass was due at without choosing one. A character
 * built straight to level 8 owes this exactly as much as one levelled up to it, which is why it is
 * computed from the level rather than watched for during a level-up. Pure.
 *
 * `hasOptions` is asked as well as the level, because a class whose `subclass_level` is set while no
 * subclass row is loaded — the source is disabled, or the pack ships none — is a CONTENT problem, not
 * something the player can fix. Left ungated, the review bar says "choose a subclass" and the click
 * opens an empty pane. Charnik does not invent a default subclass to fill it: authoring game data is
 * the one thing it must never do.
 */
export function openSubclassChoices(
	classes: readonly DraftClassEntry[],
	graph: ContentGraph,
	nameOf: (row: LoadedRow) => string,
	hasOptions: (classId: string) => boolean,
): { index: number; className: string; level: number }[] {
	return classes.flatMap((entry, index) => {
		if (!entry.classId || entry.subclassId) return [];
		const row = graph.get(entry.classId);
		if (row?.type !== 'class') return [];
		const due = Number(row.data.subclass_level ?? 0);
		if (!due || entry.level < due || !hasOptions(entry.classId)) return [];
		return [{ index, className: nameOf(row), level: due }];
	});
}

/** One class feature as the sheet lists it: which level handed it over, from which class, and
 *  whether the character has actually reached it yet. */
export interface ClassFeatureLine {
	level: number;
	className: string;
	/** The class row's ref, as a draft's class entry holds it. */
	classId: string;
	row: LoadedRowByType<'class_feature'>;
	/** False for the look-ahead rows — what the next level or two will bring. */
	gained: boolean;
	/** Came from the chosen subclass rather than the class itself. */
	fromSubclass: boolean;
}

/**
 * Every class feature the drafted classes grant, gained ones first, then a short look-ahead.
 *
 * Mirrors the derive's feature gates exactly (level ≤, matching edition, base features always,
 * subclass features only for the chosen subclass) so the sheet can never list a feature the engine
 * did not apply. Deduped by (id, level, subclass) across sources, like the derive does. Pure.
 *
 * `lookaheadLevels` is why this is worth showing at all: a character built straight to level 5 wants
 * to see that level 6 is where the aura arrives.
 */
export interface ClassFeatureInput {
	classes: readonly DraftClassEntry[];
	graph: ContentGraph;
	system: string;
	nameOf: (row: LoadedRow) => string;
	/** How far past the current level to preview. */
	lookaheadLevels?: number;
}

export function classFeatureLines({
	classes,
	graph,
	system,
	nameOf,
	lookaheadLevels = 3,
}: ClassFeatureInput): ClassFeatureLine[] {
	const out = [
		...activeClassFeatures(classes, graph, system, { extraLevels: lookaheadLevels }),
	].map((f) => ({
		level: f.level,
		className: nameOf(f.classRow),
		classId: f.classRow.effectiveId,
		row: f.row,
		gained: f.gained,
		fromSubclass: f.fromSubclass,
	}));
	return out.sort((a, b) => a.level - b.level || a.className.localeCompare(b.className));
}
