import { describe, expect, it } from 'vitest';
import postcss from 'postcss';
import { HOVER_INPUT, hoverByInput } from '../tools/postcss-hover-by-input.mjs';
import { INPUT } from '../src/lib/stores/input-modality.svelte.ts';

/** The rules it writes, without the whitespace postcss chooses around a moved node. */
const run = async (css: string) =>
	(await postcss([hoverByInput()]).process(css, { from: undefined })).css.replace(/\s*\n\s*/g, '');

const SCREEN = ":where(html:not([data-input='finger']))";
const MOUSE = ":where(html[data-input='mouse'])";
/** What one hover rule becomes: the hovering screen's half, then the moving mouse's. */
const both = (selector: string, body = '{x:y}') =>
	`@media (hover: hover){${SCREEN} ${selector}${body}}${MOUSE} ${selector}${body}`;

describe('hover by the input in use', () => {
	it('reads the values inputModality writes', () => {
		expect(HOVER_INPUT).toEqual({ finger: INPUT.finger, mouse: INPUT.mouse });
	});

	it('lights on a hovering screen unless a finger pressed last, and wherever a mouse moves', async () => {
		expect(await run('.a:hover{x:y}.b{x:y}')).toBe(`${both('.a:hover')}.b{x:y}`);
	});

	it("splits a list, so the keyboard's half stays on every screen", async () => {
		expect(await run('.a:hover, .a:focus-visible{x:y}')).toBe(
			`.a:focus-visible{x:y}${both('.a:hover')}`,
		);
	});

	it('finds hover inside :has(), :is() and :not(), and finishes', async () => {
		for (const selector of ['.a:has(.b:hover)', '.a:is(:hover, :focus)', '.a:not(:hover)'])
			expect(await run(`${selector}{x:y}`)).toBe(both(selector));
	});

	it('puts the condition ON a selector that starts at the root', async () => {
		expect(await run(':root[data-theme] .a:hover{x:y}')).toBe(
			`@media (hover: hover){:root:where(:not([data-input='finger']))[data-theme] .a:hover{x:y}}` +
				`:root:where([data-input='mouse'])[data-theme] .a:hover{x:y}`,
		);
	});

	it('leaves a rule a hover media query already decides', async () => {
		const decided = '@media (hover: none){.a:hover{x:y}}';
		expect(await run(decided)).toBe(decided);
	});

	it('does not take a lookalike name for hover', async () => {
		const css = '.a:hovered{x:y}.hover{x:y}';
		expect(await run(css)).toBe(css);
	});
});
