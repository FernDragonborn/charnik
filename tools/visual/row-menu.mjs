/*
 * A row's menu (`docs/internals/ui.md` ▸ Accessibility): every row kind opens it by a right click,
 * the context-menu key and Shift+F10 on the wide and the narrow desktop, and Escape hands the focus
 * back to the row; a held finger opens it in both compact layouts without using the row, while a
 * tap uses the row and a scroll or a second finger cancels the hold.
 *
 *   BASE=http://localhost:PORT node tools/visual/row-menu.mjs
 */
import { chromium } from 'playwright';
import { dismissMobileWarning, viewportOptions } from './play-viewports.mjs';

const BASE = process.env.BASE || 'http://localhost:5173';
const HOLD_MS = 800; // past the standard touch hold (550ms, util/touch-hold.ts)

/** Each row kind, where it lives, and the tab that shows it in each compact layout. */
const ROWS = [
	{ kind: 'skill', row: 'main .skill-row', phoneTab: 'Skills', columnTab: 'Skills' },
	{ kind: 'attack', row: 'main .row-line', phoneTab: 'Actions', columnTab: 'Actions' },
	{
		kind: 'action',
		row: 'main .row-wrap:not(:has(.feature-item))',
		phoneTab: 'Actions',
		columnTab: 'Actions',
	},
	{ kind: 'spell', row: 'main .spell-row', phoneTab: 'Spells', columnTab: 'Spells' },
	{
		kind: 'feature',
		row: 'main .row-wrap:has(.feature-item)',
		phoneTab: ['Bio', 'Features'],
		columnTab: ['Character', 'Features'],
	},
	{ kind: 'item', row: 'main .inv-row', phoneTab: 'Items', columnTab: 'Items' },
];

const browser = await chromium.launch();
let failed = 0;
const check = (label, ok, detail = '') => {
	if (!ok) failed++;
	console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`);
};

async function open(profile) {
	const ctx = await browser.newContext(viewportOptions(profile, 800));
	const page = await ctx.newPage();
	await page.goto(`${BASE}/combat`);
	await page.waitForSelector('main .phone-play, main .column-play, main .wide-play', {
		timeout: 20000,
	});
	await dismissMobileWarning(page);
	// a native `contextmenu` that reaches the page after our own menu opened would put the
	// browser's menu over it, or close ours again
	await page.evaluate(() => {
		window.__nativeMenus = 0;
		document.addEventListener('contextmenu', (e) => {
			if (!e.defaultPrevented) window.__nativeMenus++;
		});
	});
	return { ctx, page };
}

// a popover beside its row, or on the phone a drawer along the bottom edge
const menu = (page) => page.locator('.popup[role=dialog], .phone-drawer[role=dialog]');
const menuTitle = async (page) =>
	(await menu(page).count()) ? (await menu(page).locator('.popup-heading').innerText()).trim() : '';

/** A tab by its name, or a path of tabs inside tabs (the Character panel holds its features). */
async function showTab(page, names) {
	for (const name of [names ?? []].flat()) {
		const tab = page.getByRole('tab', { name, exact: true }).first();
		if (await tab.count()) await tab.click();
	}
}

async function desktopPass(label, profile, tabOf) {
	console.log(`\n== ${label}`);
	const { ctx, page } = await open(profile);
	for (const r of ROWS) {
		await showTab(page, tabOf(r));
		const row = page.locator(r.row).first();
		if (!(await row.count())) {
			check(`${r.kind}: a row exists`, false);
			continue;
		}
		// right click
		await row.click({ button: 'right', position: { x: 8, y: 8 } });
		const title = await menuTitle(page);
		check(`${r.kind}: right click opens its menu`, title !== '', title);
		await page.keyboard.press('Escape');
		check(`${r.kind}: Escape closes it`, (await menu(page).count()) === 0);
		// the keyboard: the row's own Tab stop, then each key
		for (const key of ['ContextMenu', 'Shift+F10']) {
			const stop = row.locator('button, [tabindex="0"], a[href], summary').first();
			await ((await stop.count()) ? stop : row).focus();
			await page.keyboard.press(key);
			const opened = await menuTitle(page);
			const inside = await page.evaluate(() => Boolean(document.activeElement?.closest('.popup')));
			check(`${r.kind}: ${key} opens it with the focus inside`, opened !== '' && inside, opened);
			await page.keyboard.press('Escape');
			const back = await row.evaluate(
				(el) => el.contains(document.activeElement) || el === document.activeElement,
			);
			check(`${r.kind}: ${key} → Escape returns the focus to the row`, back);
		}
	}
	check(
		'no native context menu reached the page',
		(await page.evaluate(() => window.__nativeMenus)) === 0,
	);
	await ctx.close();
}

/** Real touch points through CDP — what a finger sends, not a synthesised DOM event. */
async function touchPass(label, profile, tabOf) {
	console.log(`\n== ${label}`);
	const { ctx, page } = await open(profile);
	const cdp = await ctx.newCDPSession(page);
	const touch = (type, points) =>
		cdp.send('Input.dispatchTouchEvent', {
			type,
			touchPoints: points.map(([x, y], id) => ({ x, y, id })),
		});
	const lastRoll = () =>
		page.evaluate(() => document.querySelector('.phone-last, .column-last')?.textContent ?? '');
	const closeMenu = async () => {
		if (await menu(page).count()) await page.keyboard.press('Escape');
	};
	for (const r of ROWS) {
		await showTab(page, tabOf(r));
		const row = page.locator(r.row).first();
		if (!(await row.count())) {
			check(`${r.kind}: a row exists`, false);
			continue;
		}
		await row.scrollIntoViewIfNeeded();
		const box = await row.boundingBox();
		const at = [box.x + Math.min(40, box.width / 3), box.y + box.height / 2];

		// held still: the menu, and the release does not use the row
		const before = await lastRoll();
		await touch('touchStart', [at]);
		await page.waitForTimeout(HOLD_MS);
		await touch('touchEnd', []);
		await page.waitForTimeout(200);
		const title = await menuTitle(page);
		check(`${r.kind}: a held finger opens its menu`, title !== '', title);
		check(`${r.kind}: the release does not use the row`, (await lastRoll()) === before);
		await closeMenu();

		// moved: a scroll, not a hold
		await touch('touchStart', [at]);
		for (let dy = 4; dy <= 40; dy += 4) await touch('touchMove', [[at[0], at[1] - dy]]);
		await page.waitForTimeout(HOLD_MS);
		await touch('touchEnd', []);
		await page.waitForTimeout(200);
		check(`${r.kind}: a scroll cancels the hold`, (await menu(page).count()) === 0);
		await closeMenu();

		// a second finger: a pinch, not a hold
		await touch('touchStart', [at]);
		await touch('touchStart', [at, [at[0] + 80, at[1] + 120]]);
		await page.waitForTimeout(HOLD_MS);
		await touch('touchEnd', []);
		await page.waitForTimeout(200);
		check(`${r.kind}: a second finger cancels the hold`, (await menu(page).count()) === 0);
		await closeMenu();
	}
	// a tap uses the row: a skill rolls
	await showTab(page, tabOf(ROWS[0]));
	const skill = page.locator(ROWS[0].row).first();
	await skill.scrollIntoViewIfNeeded();
	const box = await skill.boundingBox();
	const before = await lastRoll();
	await touch('touchStart', [[box.x + 20, box.y + box.height / 2]]);
	await touch('touchEnd', []);
	await page.waitForTimeout(400);
	check(
		'a tap on a skill rolls it, without a menu',
		(await lastRoll()) !== before && (await menu(page).count()) === 0,
	);
	await ctx.close();
}

await desktopPass('wide desktop · mouse and keyboard', { width: 1280, touch: false }, () => '');
await desktopPass(
	'narrow desktop · mouse and keyboard',
	{ width: 768, touch: false },
	(r) => r.columnTab,
);
await touchPass('phone · finger', { width: 393, touch: true }, (r) => r.phoneTab);
await touchPass('narrow desktop · finger', { width: 900, touch: true }, (r) => r.columnTab);
await browser.close();
process.exit(failed ? 1 : 0);
