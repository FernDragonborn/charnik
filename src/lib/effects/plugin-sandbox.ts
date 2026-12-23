/*
 * L3 sandbox host — QuickJS-in-WASM (quickjs-ng, SYNC build) behind the `PluginEvaluator` seam.
 *
 * Proven container, zero DIY (PLAN "PLG design decisions"): limits are the library's own APIs
 * (`setInterruptHandler` / `setMemoryLimit` / `setMaxStackSize`); quickjs-NG is used specifically
 * because its regexp engine honours the interrupt (PLG-SEC 1b — the canonical handler pattern runs
 * a regexp over hostile `args`, so ReDoS must be interruptible).
 *
 * Containment model (docs/internals/plugins.md §5):
 * - one RUNTIME per plugin (PLG-SEC 14 — no shared globals between plugins);
 * - zero-capability context: nothing injected; Date excluded via the intrinsics config;
 *   Math.random / WeakRef / FinalizationRegistry / performance / the `eval` binding neutered by
 *   the setup script (not intrinsic flags) — integration tests assert every removal;
 * - the boundary is ONE JSON string, built by `JSON.stringify` INSIDE the sandbox and length-capped
 *   by the registry BEFORE `JSON.parse` (PLG-SEC 1c) — the host never walks live sandbox objects,
 *   and a returned Promise is an invalid result (the job queue is never drained);
 * - fail-closed: any limit trip disposes the context; it is rebuilt lazily on the next call
 *   (PLG-SEC 8 "context recycled after any limit trip").
 *
 * This module is imported DYNAMICALLY (plugin-host.ts) only when ≥1 plugin is enabled on desktop —
 * the web build never executes it (PLG-SEC 21).
 */
import { asText } from '../util/format';
import {
	newQuickJSWASMModuleFromVariant,
	DefaultIntrinsics,
	type QuickJSContext,
	type QuickJSHandle,
	type QuickJSRuntime,
	type QuickJSWASMModule,
} from 'quickjs-emscripten-core';
import {
	OVER_BUDGET,
	type PluginCallOutcome,
	type PluginEvaluator,
	type PluginTokenRef,
} from './plugin-registry';

/** Per-call budget in interpreter steps (§5 budgets) — the count of QuickJS interrupt checks. It
 *  does not move with load, so whether a handler is "over budget" is a property of the plugin rather
 *  than of how busy the machine was. The engine's check counter runs on across calls, so the same
 *  call can land one check either side; only a handler sitting on the line feels that. Arithmetic
 *  over the args takes 0–2; a tight infinite loop burns 100 in about 5 ms. */
const CALL_STEP_BUDGET = 100;
/** Step budget for evaluating `main.js` itself (once per boot). */
const LOAD_STEP_BUDGET = 500;
/** Wall-clock backstops behind the step budgets, read at an interrupt check, for the work neither
 *  the interrupt nor the builtin charge below sees. Far above any honest handler. Stopping a native
 *  builtin mid-way needs a thread the host can kill, and derive is synchronous. */
const CALL_BACKSTOP_MS = 50;
const LOAD_BACKSTOP_MS = 250;
/** One evaluation that took longer than this is a limit trip, whatever it counted and returned: the
 *  last line behind both, for native work nobody listed (an object spread in a loop charges nothing).
 *  It cannot shorten the stall, only stop it from coming back, since three trips disable a handler.
 *  Twenty backstops, so a busy machine does not fail an honest handler that ends in milliseconds. */
const STALL_MS = 1000;
/** Characters or elements a builtin may read or return per step it is charged. A step is about ten
 *  thousand branches of plugin code; a builtin walks sixteen thousand characters in far less, so the
 *  charge is generous to honest work, and the host's own parse of a ctx below that size costs none. */
const BUILTIN_UNITS_PER_STEP = 16 * 1024;
/** Sandbox memory limit, bytes. */
const MEMORY_LIMIT = 8 * 1024 * 1024;
/** Sandbox stack limit, bytes. */
const STACK_LIMIT = 256 * 1024;
/** `main.js` size cap (docs/internals/plugins.md §2) — enforced at discovery too; defense in depth here. */
const MAX_MAIN_JS_BYTES = 256 * 1024;

/** Neuter the non-intrinsic determinism/side-channel surfaces (PLG-SEC 1) and freeze the result so
 *  plugin code can't restore them. Runs BEFORE `main.js`. `Date` is excluded via the intrinsics
 *  config (the spec-preferred path where a flag exists); `eval`'s binding is nulled here because
 *  its intrinsic must stay on for the host's own `evalCode` boundary. */
const SETUP_SCRIPT = `
"use strict";
// Steps for the work a native builtin does between two interrupt checks: QuickJS checks about once
// per ten thousand branches, so a loop of 'x'.repeat(4e6) ran for seconds at zero steps. Every
// builtin whose work grows with its input is wrapped to charge the characters or elements it reads
// before it runs and what it returns after, through the host's spend(), which throws once the
// budget is gone. What the wrappers need is captured here, before any plugin code can replace it.
const spend = globalThis.__charnikSpend;
delete globalThis.__charnikSpend;
const apply = Reflect.apply;
const defineProperty = Object.defineProperty;
const PER_STEP = ${BUILTIN_UNITS_PER_STEP};
let pending = 0;
// once the host has refused a charge, every guarded builtin refuses BEFORE it runs: a handler that
// catches the throw must not get the work done anyway, one throw later each time
let exhausted = false;
const sizeOf = (v) => {
	if (v === null || v === undefined) return 0;
	if (typeof v.length === "number") return v.length;
	return typeof v.size === "number" ? v.size : 0;
};
const charge = (units) => {
	pending += units;
	if (pending < PER_STEP) return;
	const steps = Math.floor(pending / PER_STEP);
	pending -= steps * PER_STEP;
	try {
		spend(steps);
	} catch (e) {
		exhausted = true;
		throw e;
	}
};
const guard = (owner, names) => {
	for (let i = 0; i < names.length; i++) {
		const name = names[i];
		const native = owner[name];
		if (typeof native !== "function") continue;
		const guarded = {
			[name](...args) {
				if (exhausted) throw new RangeError("over budget");
				let units = sizeOf(this);
				for (let j = 0; j < args.length; j++) units += sizeOf(args[j]);
				charge(units);
				const out = apply(native, this, args);
				charge(sizeOf(out));
				return out;
			},
		}[name];
		defineProperty(owner, name, { value: guarded, writable: false, configurable: false });
	}
};
guard(String.prototype, ["repeat", "padStart", "padEnd", "split", "replace", "replaceAll", "concat",
	"normalize", "toLowerCase", "toUpperCase", "toLocaleLowerCase", "toLocaleUpperCase", "trim",
	"trimStart", "trimEnd", "indexOf", "lastIndexOf", "includes", "match", "matchAll", "search",
	"localeCompare", "toWellFormed", "isWellFormed", "slice", "substring", "substr", Symbol.iterator]);
guard(Array.prototype, ["join", "toString", "toLocaleString", "sort", "toSorted", "reverse",
	"toReversed", "fill", "splice", "toSpliced", "concat", "flat", "indexOf", "lastIndexOf",
	"includes", "copyWithin", "with", "slice", "map", "filter", "forEach", "some", "every", "reduce",
	"reduceRight", "find", "findIndex", "findLast", "findLastIndex", "flatMap", "push", "unshift",
	"shift", Symbol.iterator]);
guard(Object.getPrototypeOf(Uint8Array.prototype), ["fill", "set", "sort", "toSorted",
	"join", "indexOf", "lastIndexOf", "includes", "reverse", "toReversed", "copyWithin", "with",
	"slice", "map", "filter", "forEach", "some", "every", "reduce", "reduceRight", "find",
	"findIndex", "findLast", "findLastIndex", Symbol.iterator]);
// a spread of a collection asks for its iterator, so the iterator is what is charged
guard(Map.prototype, ["forEach", "entries", "keys", "values", Symbol.iterator]);
guard(Set.prototype, ["forEach", "entries", "keys", "values", "union", "intersection", "difference",
	"symmetricDifference", "isSubsetOf", "isSupersetOf", "isDisjointFrom", Symbol.iterator]);
guard(globalThis, ["encodeURI", "encodeURIComponent", "decodeURI", "decodeURIComponent", "escape",
	"unescape", "parseInt", "parseFloat"]);
guard(RegExp.prototype, ["exec", "test"]);
guard(JSON, ["parse", "stringify"]);
guard(Object, ["keys", "values", "entries", "assign", "fromEntries", "getOwnPropertyNames"]);
guard(Array, ["from", "of"]);
guard(String, ["fromCharCode", "fromCodePoint", "raw"]);
Math.random = () => { throw new Error("Math.random is removed (determinism is mandatory)"); };
Object.freeze(Math);
// the call wrapper reports what the handler READ through JSON.stringify, and that report decides
// which memo the result is cached in — a handler that swapped JSON.stringify mid-call could claim it
// never touched ctx.play and be served its own stale answer across every HP tick. Freezing the
// object is half of it: the global BINDING is writable too, so it is pinned as well.
Object.freeze(JSON);
for (const name of ["Math", "JSON"])
	Object.defineProperty(globalThis, name, { writable: false, configurable: false });
globalThis.WeakRef = undefined;
globalThis.FinalizationRegistry = undefined;
globalThis.performance = undefined;
globalThis.eval = undefined;
// arithmetic on a big integer is native work of any length behind one operator, which nothing here can
// charge: no way to make one is left. A literal is refused before main.js runs (BIGINT_LITERAL), so the
// constructors that would compile a new one from text go too.
for (const name of ["BigInt", "BigInt64Array", "BigUint64Array"]) delete globalThis[name];
delete DataView.prototype.getBigInt64;
delete DataView.prototype.getBigUint64;
for (const made of [function () {}, async function () {}, function* () {}, async function* () {}])
	defineProperty(Object.getPrototypeOf(made), "constructor",
		{ value: undefined, writable: false, configurable: false });
delete globalThis.Function;
`;

/** A big integer written out (`10n`, `0xffn`). Read over the whole text, a string or a comment included:
 *  a refusal by mistake says what to change, a literal let through could hold the app for minutes. */
const BIGINT_LITERAL = /(?<![\w$])(?:0[xob][\da-f_]+|\d[\d_]*)n(?![\w$])/i;
const BIGINT_REFUSED =
	'big integers (a number written with n after it) are not available to plugins';

/** What the interrupt handler counts against during one `evalCode` — re-armed before each. */
interface StepBudget {
	used: number;
	limit: number;
	backstopAt: number;
}

function armBudget(budget: StepBudget, limit: number, backstopMs: number): void {
	budget.used = 0;
	budget.limit = limit;
	budget.backstopAt = now() + backstopMs;
}

/** One evaluated plugin: its isolated runtime/context + the discovered handler names. */
interface LoadedPlugin {
	namespace: string;
	code: string;
	/** Handler names whose object carries a callable `passive` (the only `api: 1` hook). */
	passiveHandlers: Set<string>;
	runtime: QuickJSRuntime | null;
	context: QuickJSContext | null;
	budget: StepBudget;
	/** The REAL main.js load error (`SyntaxError: …`), surfaced to the author instead of a generic
	 *  "handler not registered". `null` once the plugin loaded cleanly. */
	loadError: string | null;
	/** The steps the last boot spent — a reboot is charged to the call that pays for it. */
	bootSteps: number;
	/** The character the live context has run for; null before its first call. */
	scope: string | null;
}

/** Did the evaluation just run spend past its step budget? Counted, never timed: a busy machine
 *  must not fail an honest handler, and the builtin charge puts native work in the count. */
const overran = (budget: StepBudget): boolean => budget.used > budget.limit;

/** Read a thrown sandbox value as a short author-facing message (`SyntaxError: …`). Never throws. */
function errText(context: QuickJSContext, handle: QuickJSHandle): string {
	try {
		const v: unknown = context.dump(handle);
		if (v && typeof v === 'object' && 'message' in v) {
			const o = v as { name?: unknown; message?: unknown };
			return `${asText(o.name, 'Error')}: ${asText(o.message)}`.slice(0, 200);
		}
		return String(v).slice(0, 200);
	} catch {
		return 'unreadable error';
	}
}

export interface SandboxPluginSpec {
	namespace: string;
	/** The full `main.js` source (read ONCE by the host — the same buffer that was consent-hashed,
	 *  closing TOCTOU; PLG-SEC 12). */
	code: string;
}

let modulePromise: Promise<QuickJSWASMModule> | null = null;
/** The settled module, for the SYNC call path (set once by `getModule`). */
let loadedModule: QuickJSWASMModule | null = null;
async function getModule(): Promise<QuickJSWASMModule> {
	if (!modulePromise)
		modulePromise = import('@jitl/quickjs-ng-wasmfile-release-sync').then((v) =>
			newQuickJSWASMModuleFromVariant(v.default),
		);
	loadedModule = await modulePromise;
	return loadedModule;
}
/** The already-loaded WASM module (call sites run after `createSandboxEvaluator` awaited it). */
function getModuleSync(): QuickJSWASMModule {
	if (!loadedModule) throw new Error('sandbox module not initialized');
	return loadedModule;
}

/** Cap on the raw string leaving the sandbox, BEFORE `JSON.parse` (PLG-SEC 1c). Slightly above the
 *  registry's own 64 KB result cap so the registry's rejection message stays the visible one. */
const MAX_RAW_RESULT = 128 * 1024;

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** (Re)build a plugin's runtime + context and evaluate its `main.js` under the load budget.
 *  Returns an error string instead of throwing (the caller degrades). */
function bootPlugin(mod: QuickJSWASMModule, p: LoadedPlugin): string | null {
	disposePlugin(p);
	if (BIGINT_LITERAL.test(p.code)) return `main.js failed to load: ${BIGINT_REFUSED}`;
	const runtime = mod.newRuntime();
	runtime.setMemoryLimit(MEMORY_LIMIT);
	runtime.setMaxStackSize(STACK_LIMIT);
	// the interrupt check fires between JS ops AND inside quickjs-ng regexp matching; the budget is
	// re-armed per evalCode
	runtime.setInterruptHandler(
		() => ++p.budget.used > p.budget.limit || now() > p.budget.backstopAt,
	);
	// `Eval: false` would kill `evalCode` itself — the HOST boundary is eval. The intrinsic stays;
	// the sandbox-visible `globalThis.eval` binding is neutered by the setup script instead
	// (in-sandbox eval would be capability-harmless anyway — it can't reach past the container).
	const context = runtime.newContext({
		intrinsics: { ...DefaultIntrinsics, Date: false },
	});
	p.runtime = runtime;
	p.context = context;
	p.bootSteps = 0;
	armBudget(p.budget, LOAD_STEP_BUDGET, LOAD_BACKSTOP_MS);

	// the one host function a sandbox holds: the setup script captures it and deletes the global
	const spend = context.newFunction('spend', (stepsHandle) => {
		const steps = context.getNumber(stepsHandle);
		p.budget.used += Number.isFinite(steps) && steps > 0 ? steps : 0;
		if (p.budget.used > p.budget.limit) return { error: context.newError(OVER_BUDGET) };
		return undefined;
	});
	context.setProp(context.global, '__charnikSpend', spend);
	spend.dispose();

	const setup = context.evalCode(SETUP_SCRIPT, 'charnik-setup.js');
	if (setup.error) {
		setup.error.dispose();
		disposePlugin(p);
		return 'sandbox setup failed';
	}
	setup.value.dispose();

	const mainStarted = now();
	const main = context.evalCode(p.code, 'main.js');
	p.bootSteps += p.budget.used;
	if (!main.error && (overran(p.budget) || now() - mainStarted > STALL_MS)) {
		main.value.dispose();
		disposePlugin(p);
		return `main.js failed to load: ${OVER_BUDGET}`;
	}
	if (main.error) {
		// keep the REAL error (SyntaxError / ReferenceError + message) — this is the author's fix hint
		const msg = errText(context, main.error);
		main.error.dispose();
		disposePlugin(p);
		return `main.js failed to load: ${msg}`;
	}
	main.value.dispose();

	// discover handlers: names under globalThis.handlers with a callable `passive`
	armBudget(p.budget, LOAD_STEP_BUDGET, LOAD_BACKSTOP_MS);
	const names = context.evalCode(
		`JSON.stringify(Object.keys(globalThis.handlers ?? {}).filter(
			(k) => typeof (globalThis.handlers[k] ?? {}).passive === "function"))`,
		'charnik-discover.js',
	);
	if (names.error) {
		names.error.dispose();
		disposePlugin(p);
		return 'handler discovery failed';
	}
	p.bootSteps += p.budget.used;
	const raw = context.getString(names.value);
	names.value.dispose();
	try {
		const parsed: unknown = JSON.parse(raw);
		p.passiveHandlers = new Set(
			Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [],
		);
	} catch {
		p.passiveHandlers = new Set();
	}
	return null;
}

function disposePlugin(p: LoadedPlugin): void {
	p.context?.dispose();
	p.runtime?.dispose();
	p.context = null;
	p.runtime = null;
}

/**
 * One handler call, start to finish: the lazy re-boot after a recycled context, the in-sandbox
 * wrapper, and the single JSON string that crosses back. Lives beside the factory rather than
 * inside it because the call path is where the containment rules are, and it reads as its own unit.
 */
function callPlugin(
	p: LoadedPlugin,
	token: PluginTokenRef,
	buildJson: string,
	playJson: string,
): PluginCallOutcome {
	// context recycled after a limit trip (PLG-SEC 8): rebuild lazily, and charge the rebuild to this
	// call — a reboot paid for by nothing let a plugin that tripped cost seconds on every derive
	let rebootSteps = 0;
	if (!p.context) {
		const err = (p.loadError = bootPlugin(getModuleSync(), p));
		rebootSteps = p.bootSteps;
		if (err || !p.context) {
			const reason = err?.endsWith(OVER_BUDGET) ? OVER_BUDGET : (err ?? 'sandbox unavailable');
			return { ok: false, reason, steps: rebootSteps };
		}
	}
	const context = p.context;

	// The wrapper runs INSIDE the sandbox: it parses the ctx halves, tracks whether the
	// handler touches `ctx.play` (the §4.2 memo split), rejects thenables (the host never
	// drains the job queue), and stringifies the outcome — so exactly ONE string crosses
	// the boundary (PLG-SEC 1c; `getString` on a primitive runs no sandbox getters).
	const code = `(() => {
		try {
			const t = ${JSON.stringify(token)};
			const b = JSON.parse(${JSON.stringify(buildJson)});
			const pl = JSON.parse(${JSON.stringify(playJson)});
			let playRead = false;
			const ctx = { api: 1, build: b };
			Object.defineProperty(ctx, "play", { get() { playRead = true; return pl; } });
			const r = globalThis.handlers[t.handlerName].passive(t, ctx);
			if (r !== undefined && r !== null && typeof r.then === "function")
				return JSON.stringify({ err: "async handlers are invalid (return plain JSON)" });
			// stringify the result BEFORE reading the flag: its getters and toJSON run in here too
			const rj = JSON.stringify(r ?? {});
			return '{"result":' + (rj === undefined ? "{}" : rj) + ',"playRead":' + playRead + '}';
		} catch (e) {
			return JSON.stringify({ err: String((e && e.message) || e).slice(0, 200) });
		}
	})()`;

	armBudget(p.budget, CALL_STEP_BUDGET, CALL_BACKSTOP_MS);
	const started = now();
	const res = context.evalCode(code, 'charnik-call.js');
	const stalled = now() - started > STALL_MS;
	const steps = rebootSteps + p.budget.used;
	// a handler that caught the over-budget throw still tripped the limit: what it returned is not
	// believed
	if (!res.error && (stalled || overran(p.budget))) {
		res.value.dispose();
		disposePlugin(p);
		return { ok: false, reason: OVER_BUDGET, steps };
	}
	if (res.error) {
		// an interrupt / OOM / stack trip lands here (the in-sandbox try can't catch those). The
		// context is dropped rather than rebuilt in place: re-evaluating `main.js` is unbounded
		// (QuickJS's interrupt handler does not cover parse or compile), so a legal 250 KB file
		// cost ~65 ms charged to THIS derive, after the aggregate budget gate had already been
		// passed. The next call boots it lazily — by which time the fail-closed counter may have
		// disabled the handler instead (PLG-SEC 8).
		res.error.dispose();
		disposePlugin(p);
		return { ok: false, reason: OVER_BUDGET, steps };
	}
	const raw = context.getString(res.value);
	res.value.dispose();
	if (raw.length > MAX_RAW_RESULT) return { ok: false, reason: 'result too large', steps };

	let parsed: { result?: unknown; playRead?: unknown; err?: unknown };
	try {
		parsed = JSON.parse(raw) as typeof parsed;
	} catch {
		return { ok: false, reason: 'invalid result: not JSON', steps };
	}
	if (parsed.err !== undefined)
		// cut on the host: the sandbox's own String.prototype.slice is the plugin's to replace
		return { ok: false, reason: asText(parsed.err, 'plugin error').slice(0, 200), steps };
	return {
		ok: true,
		resultJson: JSON.stringify(parsed.result ?? {}),
		readPlay: parsed.playRead === true,
		steps,
	};
}

/**
 * Build the `PluginEvaluator` for a set of consented, enabled plugins. Async ONLY for the one-time
 * WASM module load — every `call` afterwards is synchronous (derive stays sync). Each plugin gets
 * its own runtime; a plugin that fails to boot stays listed (has() = false → its tokens degrade).
 */
export async function createSandboxEvaluator(
	specs: SandboxPluginSpec[],
): Promise<PluginEvaluator & { dispose(): void }> {
	const mod = await getModule();
	const plugins = new Map<string, LoadedPlugin>();
	for (const spec of specs) {
		if (new TextEncoder().encode(spec.code).length > MAX_MAIN_JS_BYTES) continue;
		const p: LoadedPlugin = {
			namespace: spec.namespace,
			code: spec.code,
			passiveHandlers: new Set(),
			runtime: null,
			context: null,
			budget: { used: 0, limit: 0, backstopAt: 0 },
			loadError: null,
			bootSteps: 0,
			scope: null,
		};
		p.loadError = bootPlugin(mod, p); // boot failure leaves passiveHandlers empty → has() = false
		plugins.set(spec.namespace, p);
	}

	return {
		has(namespace, handlerName) {
			return plugins.get(namespace)?.passiveHandlers.has(handlerName) ?? false;
		},
		loadError(namespace) {
			return plugins.get(namespace)?.loadError ?? undefined;
		},
		call(token, buildJson, playJson, scope): PluginCallOutcome {
			const p = plugins.get(token.namespace);
			if (!p || !p.passiveHandlers.has(token.handlerName))
				return { ok: false, reason: 'handler not registered', steps: 0 };
			// a handler is stateless by contract, and the host holds it to that across characters: a
			// context that ran for one is dropped before another's call, so nothing it kept leaks
			if (p.scope !== scope) {
				if (p.scope !== null) disposePlugin(p);
				p.scope = scope;
			}
			return callPlugin(p, token, buildJson, playJson);
		},
		dispose() {
			for (const p of plugins.values()) disposePlugin(p);
			plugins.clear();
		},
	};
}
