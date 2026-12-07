/*
 * The play screen's layout at each threshold's edge (`docs/internals/ui.md` ▸ A narrow window): a
 * finger at 800px or less gets the phone, any other window below 1024px gets columns (three from
 * 760px), and 1024px and above gets the wide desktop. Each edge is checked on a fresh load, then one
 * page per pointer is dragged across every edge to check that the layout follows live.
 *
 *   BASE=http://localhost:PORT node tools/visual/layout-widths.mjs
 */
import { chromium } from 'playwright';
import { dismissMobileWarning, viewportOptions } from './play-viewports.mjs';

const BASE = process.env.BASE || 'http://localhost:5173';
const EDGES = [
	{ width: 799, touch: true, want: 'phone' },
	{ width: 800, touch: true, want: 'phone' },
	{ width: 801, touch: true, want: 'columns3' },
	{ width: 1023, touch: true, want: 'columns3' },
	{ width: 1024, touch: true, want: 'wide' },
	{ width: 759, touch: false, want: 'columns2' },
	{ width: 760, touch: false, want: 'columns3' },
	{ width: 800, touch: false, want: 'columns3' },
	{ width: 1023, touch: false, want: 'columns3' },
	{ width: 1024, touch: false, want: 'wide' },
];
const DRAG = {
	mouse: [
		[1023, 'columns3'],
		[759, 'columns2'],
		[760, 'columns3'],
		[400, 'columns2'],
		[1024, 'wide'],
	],
	touch: [
		[1023, 'columns3'],
		[801, 'columns3'],
		[800, 'phone'],
		[1024, 'wide'],
	],
};

const layoutOf = () => {
	if (document.querySelector('main .phone-play')) return 'phone';
	const columns = document.querySelector('main .column-play');
	if (columns) return `columns${columns.querySelectorAll('.panes > .pane').length}`;
	if (document.querySelector('main .wide-play')) return 'wide';
	return 'none';
};
/** A play screen is the window's size: anything past it, either way, is a page that scrolls away
 *  from its last roll. */
const overflow = () =>
	Math.max(
		document.documentElement.scrollWidth - document.documentElement.clientWidth,
		document.documentElement.scrollHeight - document.documentElement.clientHeight,
	);

const browser = await chromium.launch();
let failed = 0;
const report = (label, got, want, over) => {
	const ok = got === want && over <= 0;
	if (!ok) failed++;
	console.log(
		`${ok ? 'ok  ' : 'FAIL'} ${label}: ${got} (want ${want})${over > 0 ? ` overflow ${over}px` : ''}`,
	);
};

for (const edge of EDGES) {
	const ctx = await browser.newContext(viewportOptions(edge, 800));
	const page = await ctx.newPage();
	await page.goto(`${BASE}/combat`);
	await page.waitForSelector('main .phone-play, main .column-play, main .wide-play', {
		timeout: 20000,
	});
	await dismissMobileWarning(page);
	report(
		`${edge.touch ? 'touch' : 'mouse'} ${edge.width}`,
		await page.evaluate(layoutOf),
		edge.want,
		await page.evaluate(overflow),
	);
	await ctx.close();
}

for (const [pointer, steps] of Object.entries(DRAG)) {
	const ctx = await browser.newContext(
		viewportOptions({ width: 1280, touch: pointer === 'touch' }, 800),
	);
	const page = await ctx.newPage();
	await page.goto(`${BASE}/combat`);
	await page.waitForSelector('main .wide-play', { timeout: 20000 });
	for (const [width, want] of steps) {
		await page.setViewportSize({ width, height: 800 });
		await page.waitForFunction((w) => window.innerWidth === w, width);
		await dismissMobileWarning(page);
		report(
			`dragged ${pointer} ${width}`,
			await page.evaluate(layoutOf),
			want,
			await page.evaluate(overflow),
		);
	}
	await ctx.close();
}

await browser.close();
process.exit(failed ? 1 : 0);
