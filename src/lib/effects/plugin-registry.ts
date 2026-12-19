/*
 * L3 plugin REGISTRY + the derive pre-pass (docs/internals/plugins.md is the normative `api: 1` spec).
 *
 * A `plugin:<namespace>:<handlerName>[:<args>]` token is a REFERENCE — code never lives in content. The pre-pass
 * (`expandPluginEffects`) resolves every such token once per derive through an injected
 * `PluginEvaluator` (native TS in tests, the QuickJS-WASM sandbox in production — plugin-sandbox.ts)
 * and validates the result HERE, on the host side: the evaluator's output is untrusted input
 * (zod, strict caps, finite numbers, whitelisted keys). A missing/disabled/over-budget/errored
 * plugin degrades the token to an inert note — a plugin can never break the sheet.
 *
 * Placement in the derive stage list (plan.md fresh-eyes #6): the pre-pass runs BETWEEN
 * (2) resolve and (3) facts — returned `tokens` must ride `collectFacts` like content tokens.
 * Memoization: results memoized on (raw token, ctx-hash), the build/play ctx halves hashed
 * separately — a handler that never reads `ctx.play` stays cache-hot across HP ticks (§4.2).
 */
import { ISSUE_KEY } from './token-parser';
import { z } from 'zod';
import type { Ability } from '../rules/core';
import { parseToken, EFFECT_KIND, type ActiveEffect, type EffectIssue } from './token-parser';
import { ABILITY_KEY_PREFIX, writeKeyOf } from './dependency-graph';
import type { NumericFact } from './apply';
// the §4.4 target vocabulary, asked of the module that owns it. `derive-targets` is a pure leaf (no
// derive.ts, no Svelte), so this costs the effects module nothing it does not already carry.
import { isPluginContributionTarget } from '../character/derive-targets';

// --- The ctx a handler receives (docs/internals/plugins.md §4.2) ------------------------------------------
// Least-data by design: game numbers only, never names/notes/free text. Two sub-objects with
// different lifetimes — `build` changes only on a build edit, `play` changes constantly.

interface PluginCtxBuild {
	system: string;
	level: number;
	classLevels: Record<string, number>;
	proficiencyBonus: number;
	/** EFFECTIVE (post-effect) scores/mods — resolved before any handler runs (§8.4). */
	abilities: Record<Ability, { score: number; mod: number }>;
}

interface PluginCtxPlay {
	hp: number;
	hpMax: number;
	tempHp: number;
	/** SAME names as the L2 guard variables (`is_bloodied` → `isBloodied`), camelCased like the
	 *  rest of the ctx JSON — one vocabulary across both layers, never two names for one fact. */
	flags: { isBloodied: boolean; isRaging: boolean; isConcentrating: boolean };
	conditions: string[];
	/** REMAINING pool counts (max − spent). */
	resources: Record<string, number>;
}

export interface PluginCtx {
	api: 1;
	build: PluginCtxBuild;
	play: PluginCtxPlay;
}

/** The parsed token as the handler sees it (§4.1). */
export interface PluginTokenRef {
	namespace: string;
	handlerName: string;
	args: string;
	raw: string;
}

// --- The evaluator seam (implemented by plugin-sandbox.ts; faked in tests) ----------------------

/** One sandbox call. `resultJson` is the raw JSON string produced INSIDE the sandbox (§5: the
 *  boundary is a single string — never a live object); `readPlay` reports whether the handler
 *  touched `ctx.play` (drives the §4.2 memo split). */
/** `steps` is the interpreter work the call consumed (the sandbox's step budget unit), charged to
 *  the per-derive aggregate whether the call succeeded or not. */
export type PluginCallOutcome = (
	{ ok: true; resultJson: string; readPlay: boolean } | { ok: false; reason: string }
) & { steps: number };

export interface PluginEvaluator {
	/** Is this namespace:handlerName present AND enabled? (Missing → the token degrades without a call.) */
	has(namespace: string, handlerName: string): boolean;
	/** Run the handler synchronously. buildJson/playJson are the pre-serialized ctx halves; `scope`
	 *  is the character, and no state a handler keeps crosses from one character to another. */
	call(
		token: PluginTokenRef,
		buildJson: string,
		playJson: string,
		scope: string,
	): PluginCallOutcome;
	/** The REAL load error for a plugin that failed to evaluate (`main.js failed to load: SyntaxError
	 *  …`), so a broken plugin reports WHY instead of a generic "handler not registered". */
	loadError?(namespace: string): string | undefined;
}

let evaluator: PluginEvaluator | null = null;

/** Install the evaluator (the sandbox host, once ≥1 plugin is enabled). Replaces any previous —
 *  memoized results and failure streaks belong to the evaluator that made them, so they go with it. */
export function registerPluginEvaluator(e: PluginEvaluator): void {
	evaluator = e;
	clearPluginMemo();
}
/** Remove the evaluator (kill switch / module teardown) — plugin tokens degrade to notes. */
export function clearPluginEvaluator(): void {
	evaluator = null;
	clearPluginMemo();
}

// --- Host-side result validation (§4.3 — the sandbox output is untrusted input) -----------------

/** Result-size cap BEFORE JSON.parse (PLG-SEC 1c). */
const MAX_RESULT_JSON = 64 * 1024;
/** Aggregate plugin budget per derive, in the sandbox's interpreter steps (PLG-SEC 13) — counted,
 *  not timed, so which tokens degrade does not depend on how busy the machine is. */
const AGGREGATE_STEP_BUDGET = 400;
/** Wall-clock backstop behind it: a call can spend tens of ms in a native builtin for a single
 *  step, so many such tokens would pass the step count and still stall every derive. */
const AGGREGATE_BACKSTOP_MS = 100;
/** Consecutive failures before a plugin is disabled for the session (§5 fail-closed). */
const MAX_CONSECUTIVE_FAILURES = 3;
/** The reason a call tripped a limit — the one failure that costs a context reboot. */
export const OVER_BUDGET = 'over budget';

const contributionSchema = z.object({
	layer: z.enum(['feature', 'item', 'condition']),
	op: z.enum(['add', 'set', 'mult']),
	amount: z.number().finite().min(-1000).max(1000),
	label: z.string().max(48).optional(),
});

/** One L1 token per array element — a `;`/newline inside would smuggle N tokens past the ≤16 cap
 *  (PLG-SEC 20). Values inside ride the same host clamps as content (they hit the same parser). */
const singleToken = z
	.string()
	.max(300)
	.refine((s) => !/[;\r\n]/.test(s), 'one token per element');

const resultSchema = z.object({
	tokens: z.array(singleToken).max(16).optional(),
	contributions: z.record(z.string(), z.array(contributionSchema).max(8)).optional(),
	notes: z.array(z.string().max(200)).max(8).optional(),
});

type PluginResult = z.infer<typeof resultSchema>;

/** Parse + validate a sandbox result string. Whole-result rejection on ANY violation (§4.3). */
function validateResult(
	resultJson: string,
): { ok: true; result: PluginResult } | { ok: false; reason: string } {
	if (resultJson.length > MAX_RESULT_JSON) return { ok: false, reason: 'result too large' };
	let parsed: unknown;
	try {
		parsed = JSON.parse(resultJson);
	} catch {
		return { ok: false, reason: 'result is not JSON' };
	}
	const r = resultSchema.safeParse(parsed);
	if (!r.success) {
		// include the field PATH so an author sees WHERE (`contributions.ac.0.layer: Required`), not
		// just a bare "Required" — the point is a fixable message, not a puzzle
		const iss = r.error.issues[0];
		const where = iss?.path.length ? `${iss.path.join('.')}: ` : '';
		return { ok: false, reason: `invalid result: ${where}${iss?.message ?? 'shape'}` };
	}
	const keys = Object.keys(r.data.contributions ?? {});
	// the ≤20-key cap is what kills prototype-pollution keys (PLG-SEC 22b); folding is a string
	// compare into arrays (never `obj[key] =`), so an unknown key folds onto nothing
	if (keys.length > 20) return { ok: false, reason: 'invalid result: too many contribution keys' };
	for (const k of keys)
		// §4.4, asked of the one module that owns the target vocabulary — a second copy of it here is
		// what let eight documented keys be rejected
		if (!isPluginContributionTarget(k))
			return { ok: false, reason: `invalid result: bad target key "${k}"` };
	return { ok: true, result: r.data };
}

// --- Memoization (§4.2 memo economics; PLG-SEC 22c bounded) -------------------------------------
// Key = the raw token + the serialized ctx half(s) — the exact strings that cross the boundary, so
// there is no hash to collide (the token is attacker-controlled; a collidable checksum is out).

const MEMO_MAX = 512;
/** Handlers that read only ctx.build — cache-hot across every play-state change. */
const memoBuild = new Map<string, PluginResult>();
/** Handlers that read ctx.play — re-run whenever play-state changes. */
const memoFull = new Map<string, PluginResult>();

function memoGet(map: Map<string, PluginResult>, key: string): PluginResult | undefined {
	const hit = map.get(key);
	if (hit !== undefined) {
		// touch: re-insert so Map iteration order approximates LRU
		map.delete(key);
		map.set(key, hit);
	}
	return hit;
}
function memoSet(map: Map<string, PluginResult>, key: string, value: PluginResult): void {
	if (map.size >= MEMO_MAX) {
		const oldest = map.keys().next().value;
		if (oldest !== undefined) map.delete(oldest);
	}
	map.set(key, value);
}
/** Drop all memoized results + failure counts. Called whenever the evaluator is replaced or cleared —
 *  a memo entry belongs to the evaluator that produced it, and serving one across a swap hands back
 *  the OLD plugin's answer for a call the new one never made. */
export function clearPluginMemo(): void {
	memoBuild.clear();
	memoFull.clear();
	failCounts.clear();
	limitTrips.clear();
}

// --- Fail-closed counter (§5: 3 consecutive failures disable the plugin for the session) --------
// Keyed by (namespace, handler, characterId). The character is in the key because a handler that
// fails only on ONE character's ctx (a bug at a high level, a ctx field that character lacks) must
// NOT disable the plugin for OTHER characters. The HANDLER is in it because a plugin's handlers fail
// independently: with one counter per plugin, a healthy sibling's success wiped the hanging
// handler's strikes on every derive, so the streak never reached three and the hang was paid for
// again on every HP tick, for as long as the plugin stayed enabled.

const failCounts = new Map<string, number>();
/** NUL joins the parts — none of a namespace (grammar `[a-z0-9-]`), a handler name or a character id
 *  contains it. */
const failKey = (namespace: string, handlerName: string, scope: string): string =>
	`${namespace}\0${handlerName}\0${scope}`;
/** Limit trips, counted apart and never wiped by a success (audit-oct-27 S14): each one drops the
 *  sandbox context and pays its reboot on the next call, so a handler that trips every other call
 *  would otherwise cost that forever while its streak of failures never reached three. */
const limitTrips = new Map<string, number>();
const isDisabled = (key: string): boolean =>
	(failCounts.get(key) ?? 0) >= MAX_CONSECUTIVE_FAILURES ||
	(limitTrips.get(key) ?? 0) >= MAX_CONSECUTIVE_FAILURES;
function noteFailure(key: string, reason = ''): void {
	failCounts.set(key, (failCounts.get(key) ?? 0) + 1);
	if (reason === OVER_BUDGET) limitTrips.set(key, (limitTrips.get(key) ?? 0) + 1);
}
function noteSuccess(key: string): void {
	failCounts.delete(key);
}

// --- The pre-pass ------------------------------------------------------------------------------

export interface PluginExpansion {
	/** Synthetic carriers for returned `tokens` — fold at the CARRYING effect's layer with its
	 *  source (§4.4a attribution); consumed by a second `collectFacts` merge. */
	syntheticEffects: ActiveEffect[];
	/** Pre-folded `contributions`, host-stamped `"<namespace>: <label>"` (PLG-SEC 16) as NumericFacts. */
	numeric: NumericFact[];
	/** Plain-text notes for the effects panel (§4.3; rendered as text ONLY — PLG-SEC 3). */
	notes: { source: string; text: string }[];
	/** Failed/unavailable plugin tokens — the same inert-note channel unknown tokens use. */
	unknown: { source: string; token: string }[];
}

const emptyExpansion = (): PluginExpansion => ({
	syntheticEffects: [],
	numeric: [],
	notes: [],
	unknown: [],
});

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Resolve every `plugin:` token in the resolved effect list — once per DISTINCT token (memoized),
 * applied once per CARRYING occurrence (§4.4a). Returns `null` when no plugin token is present
 * (the ~always fast path: zero cost without plugins). Failures degrade per-token to inert notes
 * + an `issues` entry; the aggregate budget degrades the REMAINDER once exhausted.
 *
 * `scope` is the character identity (`character.id`) — the fail-closed counter is keyed per
 * (namespace, handler, scope), so neither one character's ctx nor one healthy handler decides
 * anything for the others (see `failKey`).
 */
export function expandPluginEffects(
	effects: ActiveEffect[],
	ctx: PluginCtx,
	issues: EffectIssue[],
	scope = '',
): PluginExpansion | null {
	let any = false;
	for (const eff of effects) {
		for (const t of eff.tokens) if (parseToken(t).kind === EFFECT_KIND.plugin) any = true;
		if (any) break;
	}
	if (!any) return null;

	const out = emptyExpansion();
	const buildJson = JSON.stringify(ctx.build);
	const playJson = JSON.stringify(ctx.play);
	const budget: BudgetState = { t0: now(), steps: 0, over: false };

	// ONE user-facing sentence for every way a plugin can fail — the dozen internal reasons (over
	// budget, result too large, bad target key, handler not registered…) are all the same fact to the
	// person reading the panel, and all have the same next step. The exact fault rides in `detail`.
	const degrade = (eff: ActiveEffect, token: string, reason: string): void => {
		out.unknown.push({ source: eff.source, token });
		issues.push({
			source: eff.source,
			token,
			key: ISSUE_KEY.pluginFailed,
			detail: reason,
		});
	};

	for (const eff of effects) {
		for (const token of eff.tokens) {
			const p = parseToken(token);
			if (p.kind !== EFFECT_KIND.plugin || !p.plugin) continue;
			const { namespace, handlerName, args } = p.plugin;
			const ref: PluginTokenRef = { namespace, handlerName, args, raw: token };
			const keys: TokenKeys = {
				build: JSON.stringify([token, buildJson]),
				full: JSON.stringify([token, buildJson, playJson]),
				buildJson,
				playJson,
				scope,
			};
			// fail-closed counter is per (namespace, handler, character) — a fail on THIS handler, for
			// THIS character only
			const r = resolvePluginToken(ref, failKey(namespace, handlerName, scope), keys, budget);
			if (!r.ok) {
				degrade(eff, token, r.reason);
				continue;
			}
			for (const late of applyResult({ out, eff, namespace, token, result: r.result }))
				degrade(eff, late, 'an ability score is what a plugin reads, so it cannot change one');
		}
	}
	return out;
}

/** Aggregate sandbox-call budget state, threaded through one derive's token resolutions. */
interface BudgetState {
	t0: number;
	steps: number;
	over: boolean;
}

/** The two memo keys (build-only + full) for a token plus the ctx JSON the sandbox call needs. */
interface TokenKeys {
	build: string;
	full: string;
	buildJson: string;
	playJson: string;
	scope: string;
}

/** Resolve ONE plugin token to its validated result — a memo hit or a fresh sandbox call — or a
 *  degrade reason. Mutates `budget.over` (aggregate cutoff) and the memo caches, and records
 *  fail/success on `fkey` (the per-(namespace, handler, character) fail-closed counter). */
function resolvePluginToken(
	ref: PluginTokenRef,
	fkey: string,
	keys: TokenKeys,
	budget: BudgetState,
): { ok: true; result: PluginResult } | { ok: false; reason: string } {
	const { namespace, handlerName } = ref;
	if (!evaluator) return { ok: false, reason: 'plugin not available (no plugins enabled)' };
	if (isDisabled(fkey)) return { ok: false, reason: 'plugin disabled after repeated failures' };
	if (!evaluator.has(namespace, handlerName)) {
		// a broken main.js reports its REAL error; otherwise it's a genuine unknown handler
		const loadErr = evaluator.loadError?.(namespace);
		return {
			ok: false,
			reason: loadErr
				? `plugin "${namespace}": ${loadErr}`
				: `plugin "${namespace}" missing/disabled or handler "${handlerName}" not registered`,
		};
	}
	// memo lookup: build-only first (the common, cache-hot case), then the full key
	const hit = memoGet(memoBuild, keys.build) ?? memoGet(memoFull, keys.full);
	if (hit) return { ok: true, result: hit };
	if (
		budget.over ||
		budget.steps > AGGREGATE_STEP_BUDGET ||
		now() - budget.t0 > AGGREGATE_BACKSTOP_MS
	) {
		budget.over = true;
		return { ok: false, reason: 'plugin budget for this computation exhausted' };
	}
	const outcome = evaluator.call(ref, keys.buildJson, keys.playJson, keys.scope);
	budget.steps += outcome.steps;
	if (!outcome.ok) {
		noteFailure(fkey, outcome.reason);
		const suffix = isDisabled(fkey) ? '; plugin disabled for the session' : '';
		return { ok: false, reason: `${outcome.reason}${suffix}` };
	}
	const v = validateResult(outcome.resultJson);
	if (!v.ok) {
		noteFailure(fkey);
		const suffix = isDisabled(fkey) ? '; plugin disabled for the session' : '';
		return { ok: false, reason: `${v.reason}${suffix}` };
	}
	noteSuccess(fkey);
	memoSet(
		outcome.readPlay ? memoFull : memoBuild,
		outcome.readPlay ? keys.full : keys.build,
		v.result,
	);
	return { ok: true, result: v.result };
}

interface ApplyResultInput {
	out: PluginExpansion;
	eff: ActiveEffect;
	namespace: string;
	token: string;
	result: PluginResult;
}

/** Fold one validated result into the expansion, attributed to the CARRYING effect (§4.4a). */
/** Does a returned token write an ability score? Those are folded before any plugin runs — they are
 *  its input — so one returned here would change nothing, and must say so rather than vanish. */
const writesAbilityScore = (token: string): boolean =>
	writeKeyOf(parseToken(token))?.startsWith(ABILITY_KEY_PREFIX) ?? false;

/** Apply a validated result; hands back the returned tokens it could not apply. */
function applyResult({ out, eff, namespace, token, result }: ApplyResultInput): string[] {
	const tooLate = (result.tokens ?? []).filter(writesAbilityScore);
	if (result.tokens?.length) {
		// nested `plugin:` tokens are IGNORED (no recursion — §4.3)
		const tokens = result.tokens.filter(
			(t) => parseToken(t).kind !== EFFECT_KIND.plugin && !writesAbilityScore(t),
		);
		if (tokens.length)
			out.syntheticEffects.push({
				source: `${eff.source} · ${namespace}`,
				layer: eff.layer,
				tokens,
				...(eff.classId !== undefined ? { classId: eff.classId } : {}),
			});
	}
	for (const [target, contribs] of Object.entries(result.contributions ?? {})) {
		for (const c of contribs) {
			out.numeric.push({
				target,
				op: c.op,
				layer: c.layer,
				// host-stamped provenance: a plugin cannot masquerade as core math (PLG-SEC 16)
				source: `${namespace}: ${c.label ?? token}`,
				token,
				amount: c.amount,
			});
		}
	}
	for (const text of result.notes ?? [])
		out.notes.push({ source: `${eff.source} · ${namespace}`, text });
	return tooLate;
}
