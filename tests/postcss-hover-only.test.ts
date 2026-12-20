import { describe, expect, it } from 'vitest';
import postcss from 'postcss';
import { hoverOnlyWherePointerHovers } from '../tools/postcss-hover-only.mjs';

/** The rules it writes, without the whitespace postcss chooses around a moved node. */
const run = async (css: string) =>
	(await postcss([hoverOnlyWherePointerHovers()]).process(css, { from: undefined })).css.replace(
		/\s*\n\s*/g,
		'',
	);

describe('hover only where a pointer hovers', () => {
	it('wraps a hover rule and leaves the rest of the sheet alone', async () => {
		expect(await run('.a:hover{color:red}.b{color:blue}')).toBe(
			'@media (hover: hover){.a:hover{color:red}}.b{color:blue}',
		);
	});

	it("splits a list, so the keyboard's half stays on every screen", async () => {
		expect(await run('.a:hover, .a:focus-visible{color:red}')).toBe(
			'.a:focus-visible{color:red}@media (hover: hover){.a:hover{color:red}}',
		);
	});

	it('finds hover inside :has(), :is() and :not(), and finishes', async () => {
		for (const selector of ['.a:has(.b:hover)', '.a:is(:hover, :focus)', '.a:not(:hover)'])
			expect(await run(`${selector}{x:y}`)).toBe(`@media (hover: hover){${selector}{x:y}}`);
	});

	it('leaves a rule a hover media query already decides, and a nested one inside its parent', async () => {
		const decided = '@media (hover: none){.a:hover{x:y}}';
		expect(await run(decided)).toBe(decided);
		expect(await run('.a{&:hover{x:y}}')).toBe('.a{@media (hover: hover){&:hover{x:y}}}');
	});

	it('does not take a lookalike name for hover', async () => {
		const css = '.a:hovered{x:y}.hover{x:y}';
		expect(await run(css)).toBe(css);
	});
});
