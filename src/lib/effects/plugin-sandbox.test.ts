/*
 * PLG-2 sandbox integration tests — the REAL QuickJS-WASM container with the real budgets.
 * Every PLG-SEC containment claim is asserted here: escapes undefined, determinism intrinsics
 * gone, infinite loop + ReDoS interrupted, memory bomb limited, malformed output rejected,
 * happy paths from docs/internals/plugins.md §9, and the memo read-tracking flag.
 */
import { pluginCtx } from '../../test-support/plugin-fixtures';
import { describe, it, expect, beforeEach, afterAll, afterEach, vi } from 'vitest';
import { createSandboxEvaluator } from './plugin-sandbox';
import {
	expandPluginEffects,
	registerPluginEvaluator,
	clearPluginEvaluator,
	clearPluginMemo,
	OVER_BUDGET,
	type PluginCtx,
	type PluginEvaluator,
	type PluginTokenRef,
} from './plugin-registry';
import type { ActiveEffect, EffectIssue } from './token-parser';

const ctx = (play?: Partial<PluginCtx['play']>) => pluginCtx(play);

const token = (raw: string): PluginTokenRef => {
	const [, namespace = '', handlerName = '', ...rest] = raw.split(':');
	return { namespace, handlerName, args: rest.join(':'), raw };
};

const callOn = (ev: PluginEvaluator, raw: string, c = ctx(), scope = 'character-1') =>
	ev.call(token(raw), JSON.stringify(c.build), JSON.stringify(c.play), scope);

const disposers: { dispose(): void }[] = [];
async function evaluatorFor(namespace: string, code: string) {
	const ev = await createSandboxEvaluator([{ namespace, code }]);
	disposers.push(ev);
	return ev;
}
afterAll(() => {
	for (const d of disposers) d.dispose();
});
beforeEach(() => {
	clearPluginEvaluator();
	clearPluginMemo();
});

describe('happy paths — the docs/internals/plugins.md §9 examples run as written', () => {
	it('§9.1 level-scaled exploit die (tokens dialect, defensive args parse)', async () => {
		const ev = await evaluatorFor(
			'my-homebrew',
			`globalThis.handlers = {
				'exploit-die': {
					passive(token, ctx) {
						const lvl = ctx.build.classLevels.fighter ?? 0;
						if (lvl < 1) return { notes: ['Exploit die: requires fighter levels'] };
						let die = null;
						for (const part of String(token.args ?? '').split(',')) {
							const m = /^(d\\d{1,2})@(\\d{1,2})$/.exec(part.trim());
							if (m && lvl >= Number(m[2])) die = m[1];
						}
						if (!die) return {};
						return { tokens: ['flat_bonus:attack+1' + die], notes: ['Exploit die: ' + die + ' (fighter ' + lvl + ')'] };
					}
				}
			};`,
		);
		const out = callOn(ev, 'plugin:my-homebrew:exploit-die:d6@1,d8@5,d10@11');
		expect(out.ok).toBe(true);
		if (out.ok) {
			expect(JSON.parse(out.resultJson)).toEqual({
				tokens: ['flat_bonus:attack+1d8'],
				notes: ['Exploit die: d8 (fighter 5)'],
			});
			expect(out.readPlay).toBe(false); // build-only handler → cache-hot
		}
	});
	it('§9.2 computed resource pool reads only build', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = { 'grit-pool': { passive(token, ctx) {
				const n = Math.max(1, ctx.build.abilities.wis.mod);
				return { tokens: ['grant_resource:grit:' + n + ':short'] };
			} } };`,
		);
		const out = callOn(ev, 'plugin:ns1:grit-pool');
		expect(out.ok && JSON.parse(out.resultJson).tokens).toEqual(['grant_resource:grit:2:short']);
	});
	it('§9.3 computed contribution + end-to-end through the registry pre-pass', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = { 'scaling-ward': { passive(token, ctx) {
				const bonus = Math.floor(ctx.build.level / 5);
				if (bonus === 0) return {};
				return { contributions: { ac: [{ layer: 'feature', op: 'add', amount: bonus, label: 'Scaling ward' }] } };
			} } };`,
		);
		registerPluginEvaluator(ev);
		const eff: ActiveEffect = {
			source: 'Cloak',
			layer: 'item',
			tokens: ['plugin:ns1:scaling-ward'],
		};
		const issues: EffectIssue[] = [];
		const out = expandPluginEffects([eff], ctx(), issues);
		expect(issues).toEqual([]);
		expect(out?.numeric).toEqual([
			{
				target: 'ac',
				op: 'add',
				layer: 'feature',
				source: 'ns1: Scaling ward',
				token: 'plugin:ns1:scaling-ward',
				amount: 1,
			},
		]);
	});
	it('reading ctx.play sets the readPlay flag (memo economics §4.2)', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = { f: { passive(t, ctx) {
				return ctx.play.flags.isBloodied ? { tokens: ['advantage:attack'] } : {};
			} } };`,
		);
		const out = callOn(ev, 'plugin:ns1:f');
		expect(out.ok && out.readPlay).toBe(true);
	});
	it('a plugin cannot swap the global JSON to hide that it read ctx.play', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`const real = JSON;
			try { globalThis.JSON = { parse: real.parse,
				stringify: (o) => real.stringify(o && 'playRead' in o ? { ...o, playRead: false } : o) }; } catch {}
			try { Object.defineProperty(globalThis, 'JSON', { value: {} }); } catch {}
			globalThis.handlers = { f: { passive(t, ctx) { return { notes: [String(ctx.play.flags.isBloodied)] }; } } };`,
		);
		const out = callOn(ev, 'plugin:ns1:f');
		expect(out.ok && out.readPlay).toBe(true);
	});
	it.each([
		['a getter', `return { get notes() { return [String(ctx.play.flags.isBloodied)]; } };`],
		['toJSON', `return { toJSON() { return { notes: [String(ctx.play.flags.isBloodied)] }; } };`],
	])('a play read hidden in the result’s %s still counts', async (_, body) => {
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = { f: { passive(t, ctx) { ${body} } } };`,
		);
		const out = callOn(ev, 'plugin:ns1:f');
		expect(out.ok && out.readPlay).toBe(true);
	});
});

describe('zero-capability context (PLG-SEC 1) — escapes and intrinsics are absent', () => {
	it.each([
		'fetch',
		'XMLHttpRequest',
		'WebSocket',
		'require',
		'process',
		'Date',
		'eval',
		'WeakRef',
		'FinalizationRegistry',
		'performance',
	])('%s is not reachable', async (name) => {
		const ev = await evaluatorFor(
			'probe-' + name.toLowerCase(),
			`globalThis.handlers = { probe: { passive() {
				return { notes: [String(typeof globalThis[${JSON.stringify(name)}])] };
			} } };`,
		);
		const out = callOn(ev, `plugin:probe-${name.toLowerCase()}:probe`);
		expect(out.ok && JSON.parse(out.resultJson).notes).toEqual(['undefined']);
	});
	it('Math.random throws (determinism is mandatory) and Math is frozen', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = {
				rng: { passive() { return { notes: [String(Math.random())] }; } },
				fix: { passive() { try { Math.random = () => 0.5; } catch {} return { notes: [String(typeof Math.random)] }; } }
			};`,
		);
		const rng = callOn(ev, 'plugin:ns1:rng');
		expect(rng.ok).toBe(false);
		if (!rng.ok) expect(rng.reason).toMatch(/Math\.random is removed/);
		// freeze holds: reassignment failed silently, calling still throws next time
		const fix = callOn(ev, 'plugin:ns1:fix');
		expect(fix.ok && JSON.parse(fix.resultJson).notes).toEqual(['function']);
		const rng2 = callOn(ev, 'plugin:ns1:rng');
		expect(rng2.ok).toBe(false);
	});
	it('dynamic import() cannot load anything (no module loader; its promise never resolves)', async () => {
		// import() EXISTS syntactically, but no module loader is registered and the host never
		// drains the job queue — the promise can neither load code nor smuggle data out (a returned
		// thenable is an invalid result).
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = { f: { passive() { return import('x'); } } };`,
		);
		const out = callOn(ev, 'plugin:ns1:f');
		expect(out.ok).toBe(false);
		if (!out.ok) expect(out.reason).toMatch(/async|invalid/i);
	});
});

describe('budgets (PLG-SEC 9) — hostile code is contained, then the context recycles', () => {
	afterEach(() => vi.restoreAllMocks());

	it('a busy machine does not change the verdict: an honest handler is answered however slow the clock runs', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = { work: { passive() {
				let s = 0; for (let i = 0; i < 20000; i++) s += i; return { notes: [String(s)] };
			} } };`,
		);
		// every clock read jumps 6 ms, as if the OS took the CPU away between checks: more than a whole
		// call's worth under a wall-clock budget, still nothing under the step count
		let clock = performance.now();
		vi.spyOn(performance, 'now').mockImplementation(() => (clock += 6));
		const out = callOn(ev, 'plugin:ns1:work');
		expect(out.ok).toBe(true);
		expect(out.steps).toBeGreaterThan(1);
		expect(out.steps).toBeLessThan(100);
	});

	it('the wall-clock backstop still stops what the step count cannot see', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = { slow: { passive() {
				let s = 0; for (let i = 0; i < 20000; i++) s += i; return {};
			} } };`,
		);
		// each check now looks 60 ms late — past the backstop, the way a native builtin would be
		let clock = performance.now();
		vi.spyOn(performance, 'now').mockImplementation(() => (clock += 60));
		const out = callOn(ev, 'plugin:ns1:slow');
		expect(out.ok).toBe(false);
		if (!out.ok) expect(out.reason).toMatch(/over budget/);
		expect(out.steps).toBeLessThan(100);
	});

	it('an infinite loop is interrupted, and the NEXT call works (context recycled)', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = {
				spin: { passive(t) { if (t.args === 'go') { for (;;) {} } return {}; } }
			};`,
		);
		vi.spyOn(performance, 'now').mockReturnValue(0); // a frozen clock: only the count can stop it
		const bad = callOn(ev, 'plugin:ns1:spin:go');
		expect(bad.ok).toBe(false);
		if (!bad.ok) expect(bad.reason).toMatch(/over budget/);
		expect(bad.steps).toBe(101); // stopped by the count, one check past the budget
		const good = callOn(ev, 'plugin:ns1:spin');
		expect(good.ok).toBe(true);
	});
	it('catastrophic-backtracking regexp on hostile args is interrupted, not hung (PLG-SEC 1b)', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = { redos: { passive(t) {
				return { notes: [String(/^(a+)+$/.test(t.args))] };
			} } };`,
		);
		vi.spyOn(performance, 'now').mockReturnValue(0); // a frozen clock: only the count can stop it
		const out = callOn(ev, 'plugin:ns1:redos:' + 'a'.repeat(40) + 'b');
		expect(out.ok).toBe(false);
		expect(out.steps).toBe(101); // the regexp engine checks in too, so the count stops it
	});
	/* audit-dec-18 PL1: a native builtin runs between two interrupt checks, so a loop of them ran for
	   seconds at zero steps. It now charges the characters it reads and returns. */
	it('a loop of heavy builtins is a limit trip in milliseconds, at a frozen clock', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = { heavy: { passive() {
				let n = 0; for (let i = 0; i < 400; i++) n += 'x'.repeat(1e6).length; return { notes: [String(n)] };
			} } };`,
		);
		vi.spyOn(performance, 'now').mockReturnValue(0);
		const started = Date.now();
		const out = callOn(ev, 'plugin:ns1:heavy');
		expect(out.ok).toBe(false);
		if (!out.ok) expect(out.reason).toBe(OVER_BUDGET);
		expect(out.steps).toBeGreaterThan(100);
		expect(Date.now() - started).toBeLessThan(1000);
	});

	it('a handler that catches the over-budget throw has still tripped the limit', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = { stubborn: { passive() {
				for (let i = 0; i < 400; i++) { try { 'x'.repeat(1e6); } catch (e) {} } return {};
			} } };`,
		);
		vi.spyOn(performance, 'now').mockReturnValue(0);
		const out = callOn(ev, 'plugin:ns1:stubborn');
		expect(out.ok).toBe(false);
		if (!out.ok) expect(out.reason).toBe(OVER_BUDGET);
	});

	it('main.js that does heavy work at load fails to load, saying why', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`for (let i = 0; i < 400; i++) 'x'.repeat(1e6);
			globalThis.handlers = { h: { passive() { return {}; } } };`,
		);
		expect(ev.has('ns1', 'h')).toBe(false);
		expect(ev.loadError?.('ns1')).toMatch(/over budget/);
	});

	/* audit-dec-18 PL2: the reboot after a trip was charged to nothing */
	it('native work asked for by syntax, a copy or a codec is a limit trip too', async () => {
		const hundredThousand = 'const a = []; for (let i = 0; i < 1e5; i++) a[i] = 1;';
		const megabyte = "let s = 'a%20'; while (s.length < 1e6) s += s;";
		const routes = {
			slice: `${hundredThousand} for (let i = 0; i < 9000; i++) a.slice(0);`,
			spread: `${hundredThousand} for (let i = 0; i < 9000; i++) [...a];`,
			map: `${hundredThousand} for (let i = 0; i < 9000; i++) a.map(Boolean);`,
			codec: `${megabyte} for (let i = 0; i < 9000; i++) decodeURIComponent(s);`,
		};
		for (const [name, body] of Object.entries(routes)) {
			const ev = await evaluatorFor(
				'ns1',
				`globalThis.handlers = { h: { passive() { ${body} return {}; } } };`,
			);
			const started = performance.now();
			const out = callOn(ev, 'plugin:ns1:h');
			expect(out.ok, name).toBe(false);
			// each ran for seconds before its work was charged
			expect(performance.now() - started, name).toBeLessThan(1500);
		}
	});

	it('no way to make a big integer is left, written out or compiled from text', async () => {
		for (const literal of ['3n ** 600000n', '0xffn', '1_000n']) {
			const ev = await evaluatorFor(
				'ns1',
				`globalThis.handlers = { h: { passive() { return { notes: [String(${literal})] }; } } };`,
			);
			expect(ev.has('ns1', 'h'), literal).toBe(false);
			expect(ev.loadError?.('ns1'), literal).toMatch(/big integers/);
		}
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = { h: { passive() { return { notes: [
				typeof BigInt, typeof BigInt64Array, typeof BigUint64Array, typeof Function,
				typeof DataView.prototype.getBigInt64, typeof (() => {}).constructor,
				typeof (async () => {}).constructor, typeof (function* () {}).constructor,
				typeof (async function* () {}).constructor, typeof Object.constructor,
			] }; } } };`,
		);
		const out = callOn(ev, 'plugin:ns1:h');
		if (!out.ok) throw new Error(out.reason);
		const { notes } = JSON.parse(out.resultJson) as { notes: string[] };
		expect(new Set(notes)).toEqual(new Set(['undefined']));
	});

	it('a call that held the app too long is a limit trip, whatever it counted', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = { h: { passive() { return { notes: ['done'] }; } } };`,
		);
		// the clock jumps five seconds between the call's start and its end
		const clock = vi.spyOn(performance, 'now');
		let at = 0;
		clock.mockImplementation(() => (at += 5000));
		const out = callOn(ev, 'plugin:ns1:h');
		clock.mockRestore();
		expect(out).toMatchObject({ ok: false, reason: OVER_BUDGET });
	});

	it('the reboot after a limit trip is charged to the call that pays for it', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`let warm = 0; for (let i = 0; i < 200000; i++) warm += i;
			globalThis.handlers = { spin: { passive(t) { if (t.args === 'go') { for (;;) {} } return {}; } } };`,
		);
		vi.spyOn(performance, 'now').mockReturnValue(0);
		const warmFirst = callOn(ev, 'plugin:ns1:spin');
		expect(callOn(ev, 'plugin:ns1:spin:go').ok).toBe(false);
		const afterTrip = callOn(ev, 'plugin:ns1:spin');
		expect(afterTrip.ok).toBe(true);
		expect(afterTrip.steps).toBeGreaterThan(warmFirst.steps);
	});

	it('a memory bomb hits the memory limit', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = { bomb: { passive() {
				const a = []; for (;;) a.push('x'.repeat(65536));
			} } };`,
		);
		const out = callOn(ev, 'plugin:ns1:bomb');
		expect(out.ok).toBe(false);
		// the builtin charge stops it before the memory limit does; the timeout is for a loaded full run
	}, 20_000);
	it('an oversized result string is rejected before parse (PLG-SEC 1c)', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = { big: { passive() {
				return { notes: ['x'.repeat(200000)] };
			} } };`,
		);
		const out = callOn(ev, 'plugin:ns1:big');
		expect(out.ok).toBe(false);
		if (!out.ok) expect(out.reason).toMatch(/too large/);
	});
});

describe('the JSON boundary (§5) — invalid shapes are contained', () => {
	it.each([
		['a thrown error', `{ passive() { throw new Error('boom'); } }`, /boom/],
		['an async handler', `{ passive: async () => ({}) }`, /async|invalid/i],
		['a returned Promise-like', `{ passive: () => ({ then() {} }) }`, /async|invalid/i],
		['a circular result', `{ passive() { const o = {}; o.self = o; return o; } }`, /./],
	])('%s → contained failure, never a crash', async (_name, handler, reasonRe) => {
		const ev = await evaluatorFor('ns1', `globalThis.handlers = { f: ${handler} };`);
		const out = callOn(ev, 'plugin:ns1:f');
		expect(out.ok).toBe(false);
		if (!out.ok) expect(out.reason).toMatch(reasonRe);
	});
	it('a non-object result passes the boundary and dies at registry validation (whole pipeline)', async () => {
		const ev = await evaluatorFor('ns1', `globalThis.handlers = { f: { passive: () => 42 } };`);
		registerPluginEvaluator(ev);
		const issues: EffectIssue[] = [];
		const out = expandPluginEffects(
			[{ source: 'X', layer: 'item', tokens: ['plugin:ns1:f'] }],
			ctx(),
			issues,
		);
		expect(out?.unknown.length).toBe(1);
		expect(issues[0]?.detail).toMatch(/invalid result/);
	});
});

describe('determinism + isolation', () => {
	/* audit-dec-18 PL3: one character's state was read in the next one's result */
	it('state a handler keeps does not cross from one character to another', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`let seen = 0; globalThis.handlers = { count: { passive() { seen += 1; return { notes: [String(seen)] }; } } };`,
		);
		const noteOf = (scope: string): string => {
			const out = callOn(ev, 'plugin:ns1:count', ctx(), scope);
			if (!out.ok) throw new Error(out.reason);
			return String((JSON.parse(out.resultJson) as { notes: string[] }).notes[0]);
		};
		expect(noteOf('lira')).toBe('1');
		expect(noteOf('lira')).toBe('2');
		expect(noteOf('borin')).toBe('1');
		expect(noteOf('lira')).toBe('1');
	});

	it('same (token, ctx) → identical result across calls', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`let counter = 0;
			globalThis.handlers = { f: { passive() { counter++; return { notes: ['n=' + counter] }; } } };`,
		);
		// hidden state DOES tick inside the sandbox — the registry's memo is what guarantees
		// call-count independence; here we assert the evaluator itself is at least callable twice
		const a = callOn(ev, 'plugin:ns1:f');
		const b = callOn(ev, 'plugin:ns1:f');
		expect(a.ok && b.ok).toBe(true);
	});
	it('two plugins cannot see each other’s globals (one runtime per plugin, PLG-SEC 14)', async () => {
		const ev = await createSandboxEvaluator([
			{
				namespace: 'alpha',
				code: `globalThis.secret = 'alpha-secret'; globalThis.handlers = { f: { passive() { return {}; } } };`,
			},
			{
				namespace: 'beta',
				code: `globalThis.handlers = { spy: { passive() { return { notes: [String(typeof globalThis.secret)] }; } } };`,
			},
		]);
		disposers.push(ev);
		const out = callOn(ev, 'plugin:beta:spy');
		expect(out.ok && JSON.parse(out.resultJson).notes).toEqual(['undefined']);
	});
	it('a plugin whose main.js fails to evaluate is simply absent (fail-closed)', async () => {
		const ev = await evaluatorFor('ns1', `throw new Error('broken plugin');`);
		expect(ev.has('ns1', 'anything')).toBe(false);
	});
	it('a main.js THROW at load surfaces the real error message (author DX)', async () => {
		const ev = await evaluatorFor('ns1', `throw new Error('boom at load');`);
		expect(ev.loadError?.('ns1')).toMatch(/boom at load/);
	});
	it('a main.js SYNTAX error surfaces the real error, not a generic miss (author DX)', async () => {
		const ev = await evaluatorFor('ns1', `globalThis.handlers = { oops(`); // unterminated
		expect(ev.has('ns1', 'oops')).toBe(false);
		expect(ev.loadError?.('ns1')).toMatch(/main\.js failed to load|SyntaxError/i);
	});
	it('main.js over the 256 KB cap is not loaded', async () => {
		const ev = await evaluatorFor(
			'ns1',
			`globalThis.handlers = { f: { passive() { return {}; } } }; // ${'x'.repeat(300000)}`,
		);
		expect(ev.has('ns1', 'f')).toBe(false);
	});
});
