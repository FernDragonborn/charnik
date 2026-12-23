/*
 * Pure spellcasting math (rules core) — slots, caster level, caps, castable pools. No content
 * graph, no effects, no Svelte: tables are passed in as plain data, so it's fully unit-testable
 * and the core stays framework-agnostic. The derive layer feeds it data from the graph.
 *
 * Model (docs/plan.md "Spellcasting model", fork 1): a slot IS a recharge-typed "castable pool"
 * tagged with a spell level; the UI renders level-tagged pools as pips. Multiclass slots are the
 * SUM of caster contributions into ONE full table (not the senior class); warlock Pact Magic is a
 * separate pool and contributes NOTHING to the shared caster level.
 */
import type { SaidText } from '#lib/util/say.ts';
import type { System } from './pipeline';

/** Multiclass caster-level contribution + rounding (data value `caster_share`). */
export type CasterShare = 'full' | 'half' | 'half_up' | 'third' | 'none';
/** The one-word recharge policies, whose single owner is `rules/recharge` — a slot pool says one of
 *  them too, and two spellings of one vocabulary is how the two would drift. The two-axis model
 *  behind the words (`{trigger, amount}`, so a wand can say "1d6+1 at dawn") lives there as well. */
export type { Recharge } from './recharge';

import type { Recharge } from './recharge';

/** A spell-slot table: character level → counts per spell level (index 0 = 1st-level slots). */
export type SlotTable = ReadonlyMap<number, readonly number[]>;

/** A castable pool — a slot group (has `spellLevel`) or a generic/limited resource. */
export interface CastPool {
	id: string;
	label: string;
	/** Set for slot pools (rendered as pips); a spell of level ≤ this can be cast from it. */
	spellLevel?: number;
	max: number;
	recharge: Recharge;
	/** Warlock Pact Magic: everything cast from this pool is upcast to `spellLevel`. */
	forcedUpcast?: boolean;
	/** A fixed-spell resource (Mystic Arcanum, item "cast X"), by spell effectiveId. */
	castsSpell?: string;
}

/** The `spellSlotsSpent` key for the Warlock Pact Magic pool. Its pips share ONE pool regardless of
 *  the spell's own level (forced upcast), so it isn't keyed by level like the "1".."9" leveled slots.
 *  Referenced everywhere the pact pool is spent / reset / rendered (one-name-per-fact). */
export const PACT_SLOT_KEY = 'pact';

/** What casting a spell should do to the leveled slot pools (AUDIT A17): spend `key` (a
 *  `spellSlotsSpent` key, "1".."9" or `pact`), do nothing (`null`), or refuse with `block`. */
/** `block` is facts, not a sentence: this module has no locale (the reason `PrepareAttempt` is). */
export type SlotSpend = { key: string } | { block: SaidText } | null;

/**
 * Which spell slot a cast of `spellLevel` consumes. The LOWEST leveled slot ≥ the spell's level that
 * still has a use left; a caster with no leveled pool falls back to the Pact Magic pool. Returns:
 *   - `null` when nothing is consumed: a cantrip (level 0), OR a true non-caster (no pool at all).
 *   - `{ key }` — the `spellSlotsSpent` key to increment (a level "1".."9", or `pact`).
 *   - `{ block }` — the caster HAS a pool but none ≥ the spell's level remain (cast refused).
 * Pure; the play-state map is read, never mutated.
 */
export function slotToSpend(
	spellLevel: number,
	pools: readonly CastPool[],
	spent: Readonly<Record<string, number>>,
	chosenLevel?: number,
): SlotSpend {
	if (spellLevel <= 0) return null; // cantrip
	const leveled = pools.filter(
		(p): p is CastPool & { spellLevel: number } => !p.forcedUpcast && p.spellLevel !== undefined,
	);
	// No leveled pool: a pure-pact caster (warlock) spends from the Pact Magic pool, which forces every
	// cast up to its own slot level; a true non-caster has no pool at all → nothing to spend. A mixed
	// caster takes the leveled slots first and the pact slot once none is left — SRD 5.1, Multiclassing:
	// pact slots cast spells "from classes with the Spellcasting class feature", and the other way round.
	if (!leveled.length) return spendPactSlot(spellLevel, pools, spent);
	const isOpen = (lvl: number) =>
		leveled.some((p) => p.spellLevel === lvl && p.max - (spent[String(p.spellLevel)] ?? 0) > 0);
	// UPCAST picker (§6): an explicit slot choice is HONOURED or blocked — never silently downshifted to
	// the auto slot (a below-level pick can't cast the spell; a chosen-but-empty level is a real block).
	if (chosenLevel !== undefined) {
		if (chosenLevel < spellLevel)
			return {
				block: {
					key: 'combat.slotRefusal.chosenTooLow',
					values: { chosen: chosenLevel, spell: spellLevel },
				},
			};
		return isOpen(chosenLevel)
			? { key: String(chosenLevel) }
			: {
					block: { key: 'combat.slotRefusal.chosenEmpty', values: { chosen: chosenLevel } },
				};
	}
	const open = leveled
		.filter((p) => p.spellLevel >= spellLevel && p.max - (spent[String(p.spellLevel)] ?? 0) > 0)
		.sort((a, b) => a.spellLevel - b.spellLevel)[0];
	if (open) return { key: String(open.spellLevel) };
	const pact = spendPactSlot(spellLevel, pools, spent);
	return pact && 'key' in pact
		? pact
		: {
				block: { key: 'combat.slotRefusal.noneLeft', values: { spell: spellLevel } },
			};
}

/** The level a Pact Magic slot casts `spellLevel` at, when a caster who ALSO has leveled slots may pay
 *  with one now — the one choice the slot picker adds for a Warlock multiclass. `null` otherwise: a
 *  pure Warlock spends the pact slot without being asked. */
export function castablePactLevel(
	spellLevel: number,
	pools: readonly CastPool[],
	spent: Readonly<Record<string, number>>,
): number | null {
	if (spellLevel <= 0 || !pools.some((p) => !p.forcedUpcast && p.spellLevel !== undefined))
		return null;
	const pact = spendPactSlot(spellLevel, pools, spent);
	return pact && 'key' in pact ? (pactPool(pools)?.spellLevel ?? null) : null;
}

/** The Warlock Pact Magic pool among a set of pools (the forced-upcast slot pool), or undefined. */
export function pactPool(
	pools: readonly CastPool[],
): (CastPool & { spellLevel: number }) | undefined {
	return pools.find(
		(p): p is CastPool & { spellLevel: number } => !!p.forcedUpcast && p.spellLevel !== undefined,
	);
}

/** Spend a Pact Magic slot for a cast of `spellLevel`: `{key:'pact'}` when the pool has a use left,
 *  `{block}` when it's exhausted or the spell outranks the pact slot level, `null` when there's no
 *  pact pool (a true non-caster). Every pact cast is forced up to the pool's slot level. */
export function spendPactSlot(
	spellLevel: number,
	pools: readonly CastPool[],
	spent: Readonly<Record<string, number>>,
): SlotSpend {
	const pact = pactPool(pools);
	if (!pact) return null; // non-caster — don't gate
	if (spellLevel > pact.spellLevel)
		return {
			block: { key: 'combat.slotRefusal.pactTooLow', values: { pact: pact.spellLevel } },
		};
	return pact.max - (spent[PACT_SLOT_KEY] ?? 0) > 0
		? { key: PACT_SLOT_KEY }
		: { block: { key: 'combat.slotRefusal.pactEmpty' } };
}

/** Every leveled slot level a spell of `spellLevel` can be cast from RIGHT NOW — each level ≥ the
 *  spell's own with at least one use left (the upcast picker's options; a SUPERSET of the auto
 *  `slotToSpend` pick). Ascending, deduped. Pact/forcedUpcast pools are excluded (warlock has its own
 *  always-max path). Empty for a cantrip or when no open slot ≥ the spell level exists. Pure. */
export function castableSlotLevels(
	spellLevel: number,
	pools: readonly CastPool[],
	spent: Readonly<Record<string, number>>,
): number[] {
	if (spellLevel <= 0) return [];
	const levels = new Set<number>();
	for (const p of pools)
		if (
			!p.forcedUpcast &&
			p.spellLevel !== undefined &&
			p.spellLevel >= spellLevel &&
			p.max - (spent[String(p.spellLevel)] ?? 0) > 0
		)
			levels.add(p.spellLevel);
	return [...levels].sort((a, b) => a - b);
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** One caster class's contribution to the shared multiclass caster level. */
export function shareContribution(share: CasterShare, classLevel: number): number {
	switch (share) {
		case 'full':
			return classLevel;
		case 'half':
			return Math.floor(classLevel / 2);
		case 'half_up':
			return Math.ceil(classLevel / 2);
		case 'third':
			return Math.floor(classLevel / 3);
		default:
			return 0;
	}
}

/** Default `caster_share` from the `caster` column when the data leaves it blank. Pact → none
 *  (Pact Magic never merges into the shared pool). */
export function shareFromCaster(caster: string | undefined): CasterShare {
	switch (caster) {
		case 'full':
			return 'full';
		case 'half':
			return 'half';
		case 'third':
			return 'third';
		default:
			return 'none'; // 'pact' | 'none' | undefined
	}
}

/** Shared multiclass caster level = SUM of contributions (NOT the senior class). Pact excluded
 *  (its classes carry share `none`). Single full caster → its own level. */
export function effectiveCasterLevel(
	entries: readonly { share: CasterShare; level: number }[],
): number {
	return entries.reduce((n, e) => n + shareContribution(e.share, e.level), 0);
}

/** Slot counts (per spell level, index 0 = 1st) at a character level, capped at 20. A caster level of
 *  0 is no slots, not the first row of the table. */
export function slotCountsFor(table: SlotTable, charLevel: number): number[] {
	if (charLevel <= 0) return [];
	return [...(table.get(clamp(charLevel, 1, 20)) ?? [])];
}

/** Highest spell level with at least one slot (0 = no leveled slots). */
export function maxSpellLevel(counts: readonly number[]): number {
	let m = 0;
	counts.forEach((c, i) => {
		if (c > 0) m = i + 1;
	});
	return m;
}

/** Cantrip damage-dice multiplier at a CHARACTER level — the 5/11/17 steps (identical in 2014 and
 *  2024, so no per-system seam): 1 die → 2/3/4 dice. Every SRD damage cantrip follows these steps
 *  (its `higher_level` prose restates them); a homebrew cantrip that scales differently simply
 *  isn't level 0-typed or overrides via its own damage column. */
export function cantripDieMultiplier(charLevel: number): number {
	if (charLevel >= 17) return 4;
	if (charLevel >= 11) return 3;
	return charLevel >= 5 ? 2 : 1;
}

/**
 * The prepared/known set SIZE. A class-table count (`class_casting`) always wins; with no row, we
 * fall back ONLY to a formula the ACTIVE system actually states.
 *
 * The two editions express this rule in different SHAPES, not just different numbers:
 *   - **5e (2014)** states it as a formula — "a number of cleric spells equal to your Wisdom
 *     modifier + your cleric level (minimum of one spell)" — so the formula IS that system's rule,
 *     and it scales with the ability score.
 *   - **5.5e (2024)** has NO such formula: the Prepared Spells column is the only source, and the
 *     count is independent of the ability score. A missing row there is missing DATA, not a rule.
 *
 * So `null` = "this system can't answer" — the caller must surface that, never silently borrow the
 * other edition's math. **Systems must not mix, ever** (docs/internals/compatibility.md); a shared fallback
 * that happened to be 2014's rule is exactly that kind of silent bleed.
 */
export function preparedCap(
	tableValue: number | undefined,
	opts: { system: System; abilityMod: number; share: CasterShare; level: number },
): number | null {
	if (tableValue != null) return tableValue;
	if (opts.system !== '5e') return null; // 2024 (and any future system) declares no formula
	const eff = opts.share === 'none' ? opts.level : shareContribution(opts.share, opts.level);
	return Math.max(1, opts.abilityMod + eff);
}

/** The highest spell level a slot can be. */
export const MAX_SLOT_LEVEL = 9;

/** Level-up additions can only use the levels the class could cast at the time. */
export interface SpellbookGrant {
	maxLevel: number;
	count: number;
	school?: string;
}

export function spellsFitBookGrants(
	spells: readonly { level: number; school: string }[],
	grants: readonly SpellbookGrant[],
): boolean {
	const remaining = grants.map((grant) => ({ ...grant })).sort((a, b) => a.maxLevel - b.maxLevel);
	for (const spell of [...spells].sort((a, b) => b.level - a.level)) {
		const fits = (grant: SpellbookGrant) => grant.count > 0 && grant.maxLevel >= spell.level;
		// Preserve the general allowance when a school-specific grant can pay for this spell.
		const grant =
			remaining.find((grant) => grant.school === spell.school && fits(grant)) ??
			remaining.find((grant) => !grant.school && fits(grant));
		if (!grant) return false;
		grant.count--;
	}
	return true;
}

export function spellbookCopyCost(level: number, percent = 100): { hours: number; gp: number } {
	return { hours: (2 * level * percent) / 100, gp: (50 * level * percent) / 100 };
}

/** The most slots of one level a sheet holds. Each is a pip to draw, and the count comes from a
 *  character's file or a class table: far past any table, and short of what hangs the page. */
const MAX_SLOTS_PER_LEVEL = 50;

/**
 * The table's slot counts plus the slots a feature gave on top of them (`play.spellSlotsGained`).
 * A gained slot is a slot of that level and nothing less: it is spent, upcast into and shown like
 * the table's own. What it does not do is raise the level of spell a caster can LEARN — that reads
 * the class's table, never this sum.
 */
export function withGainedSlots(
	counts: readonly number[],
	gained: Readonly<Record<string, number>>,
): number[] {
	const out = counts.map((count) => Math.min(count, MAX_SLOTS_PER_LEVEL));
	for (let level = 1; level <= MAX_SLOT_LEVEL; level++) {
		const extra = gained[String(level)] ?? 0;
		if (extra <= 0) continue;
		while (out.length < level) out.push(0);
		out[level - 1] = Math.min((out[level - 1] ?? 0) + extra, MAX_SLOTS_PER_LEVEL);
	}
	return out;
}

/** Turn a slot-count array into one castable pool per non-empty spell level. */
export function slotPools(
	counts: readonly number[],
	opts: {
		idPrefix: string;
		recharge: Recharge;
		forcedUpcast?: boolean;
		label?: (lvl: number) => string;
	},
): CastPool[] {
	const out: CastPool[] = [];
	counts.forEach((n, i) => {
		if (n <= 0) return;
		const spellLevel = i + 1;
		out.push({
			id: `${opts.idPrefix}-${spellLevel}`,
			label: opts.label ? opts.label(spellLevel) : `Level ${spellLevel}`,
			spellLevel,
			max: n,
			recharge: opts.recharge,
			forcedUpcast: opts.forcedUpcast ?? false,
		});
	});
	return out;
}

/** A prepared-spell entry (the two flags the cap logic reads). */
export interface PreparableSpell {
	prepared: boolean;
	alwaysPrepared: boolean;
}

/** Spells that count toward the prepared CAP: leveled + toggled-on. Always-prepared spells (domain,
 *  feat, subclass) are free and NEVER counted — the single source both the combat sheet and the
 *  spellbook use, so their caps can't diverge (D13). */
export function preparedLeveledCount(spells: readonly PreparableSpell[]): number {
	return spells.filter((s) => s.prepared && !s.alwaysPrepared).length;
}

/** Outcome of trying to flip a spell's `prepared` flag. `message` (when present) is the toast to show
 *  on refusal; a silent refusal (`ok:false` with no message) means "nothing to do".
 *
 *  It is a `SaidText` and not a sentence: this module is pure and has no locale, and the caller that
 *  toasts it does (docs/internals/ui.md ▸ Strings live in the catalogs). */
export type PrepareAttempt = { ok: true } | { ok: false; message?: SaidText };

/** Whether a spell's `prepared` flag may flip, enforcing the leveled cap. Cantrips are always known
 *  and always-prepared spells are fixed, so neither can be toggled. Pure — the caller flips on `ok`.
 *  Shared by the combat sheet and the spellbook so both enforce identical rules (D13). */
export function canTogglePrepared(
	entry: PreparableSpell | undefined,
	isCantrip: boolean,
	cap: number,
	count: number,
): PrepareAttempt {
	if (isCantrip) return { ok: false, message: { key: 'combat.notice.cantripsAlwaysKnown' } };
	if (!entry) return { ok: false };
	if (entry.alwaysPrepared) return { ok: false, message: { key: 'combat.notice.alwaysPrepared' } };
	if (!entry.prepared && count >= cap)
		return { ok: false, message: { key: 'combat.notice.preparedFull', values: { cap } } };
	return { ok: true };
}
