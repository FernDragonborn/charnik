/*
 * Arrange on the phone and the narrow desktop, by finger, mouse and keyboard
 * (`docs/internals/ui.md` ▸ A narrow window): the switch on and off, a tab hidden and shown again
 * across a reload, a row moved by Alt+arrows, and a pinned feature's star outside Arrange.
 *
 *   BASE=http://localhost:PORT node tools/visual/arrange.mjs
 */
import { chromium } from 'playwright';
import { dismissMobileWarning, viewportOptions } from './play-viewports.mjs';

const BASE = process.env.BASE || 'http://localhost:5173';
const PROFILES = [
	{ name: 'phone/finger', width: 393, touch: true, via: 'tap', tablist: '.phone-tabs' },
	{ name: 'phone/keyboard', width: 393, touch: true, via: 'key', tablist: '.phone-tabs' },
	{ name: 'columns/mouse', width: 768, touch: false, via: 'click', tablist: '.panes' },
	{ name: 'columns/keyboard', width: 512, touch: false, via: 'key', tablist: '.panes' },
];
const browser = await chromium.launch();
let failed = 0;
const check = (label, ok, detail = '') => {
	if (!ok) failed++;
	console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`);
};

for (const p of PROFILES) {
	console.log(`\n== ${p.name} ${p.width}`);
	const ctx = await browser.newContext(viewportOptions(p, 800));
	const page = await ctx.newPage();
	await page.goto(`${BASE}/combat`);
	await page.waitForSelector('main .phone-play, main .column-play', { timeout: 20000 });
	await dismissMobileWarning(page);
	const press = async (loc) => {
		if (p.via === 'tap') return loc.tap();
		if (p.via === 'click') return loc.click();
		await loc.focus();
		await page.keyboard.press(p.via === 'key' ? 'Enter' : 'Space');
	};
	const toggleSwitch = async (loc) => {
		if (p.via === 'key') {
			await loc.focus();
			await page.keyboard.press('Space');
		} else await press(loc);
	};
	const arrange = page.locator('.narrow-arrange-toggle');
	// a tab's name is its accessible name: the phone's bar draws icons alone
	const tabs = () =>
		page
			.locator(`${p.tablist} [role=tab]`)
			.evaluateAll((all) =>
				all.map((tab) => tab.getAttribute('aria-label') ?? tab.innerText.trim()),
			);
	const grips = () => page.locator('main .row-grip').count();
	const switches = () => page.locator('main .arrange-tab').count();

	check('at rest: no grips', (await grips()) === 0, `${await grips()}`);
	check('at rest: no tab switches', (await switches()) === 0);
	const before = await tabs();
	console.log('   tabs at rest:', before.join(' | '));

	await press(arrange);
	const label = await arrange.getAttribute('aria-label');
	check('arranging: button says Done', label === 'Done', label ?? '');
	if (p.via === 'key')
		check(
			'arranging: focus stays on the switch',
			await arrange.evaluate((el) => el === document.activeElement),
		);
	// grips show in the open tab (pick Actions where it exists)
	const actionsTab = page.getByRole('tab', { name: 'Actions', exact: true }).first();
	await press(actionsTab);
	check('arranging: grips appear', (await grips()) > 0, `${await grips()}`);
	check('arranging: tab switch appears', (await switches()) > 0, `${await switches()}`);

	// hide Actions
	const sw = page.locator('main .arrange-tab button').first();
	const swLabel = await sw.getAttribute('aria-label');
	await toggleSwitch(sw);
	check('switch reads off', (await sw.getAttribute('aria-pressed')) === 'false', swLabel ?? '');
	check('arranging still lists the hidden tab', (await tabs()).includes('Actions'));
	await press(arrange);
	check('done: button says Arrange', (await arrange.getAttribute('aria-label')) === 'Arrange');
	check('done: no grips', (await grips()) === 0, `${await grips()}`);
	const hidden = await tabs();
	check('done: Actions tab gone', !hidden.includes('Actions'), hidden.join(' | '));
	if (p.via === 'key')
		check(
			'done: focus stays on the switch',
			await arrange.evaluate((el) => el === document.activeElement),
		);

	// reload keeps it hidden (after the 800ms autosave)
	await page.waitForTimeout(1500);
	await page.reload();
	await page.waitForSelector('main .phone-play, main .column-play', { timeout: 20000 });
	await dismissMobileWarning(page);
	check('reload: Actions still hidden', !(await tabs()).includes('Actions'));

	// show it again
	await press(arrange);
	await press(page.getByRole('tab', { name: 'Actions', exact: true }).first());
	const sw2 = page.locator('main .arrange-tab button').first();
	check(
		'arranging: hidden tab switch is off',
		(await sw2.getAttribute('aria-pressed')) === 'false',
	);
	await toggleSwitch(sw2);
	await press(arrange);
	const after = await tabs();
	check('done: Actions back', after.includes('Actions'), after.join(' | '));
	check('tabs as at rest', JSON.stringify(after.sort()) === JSON.stringify([...before].sort()));
	// keyboard reorder while arranging: Alt+ArrowDown on the first action row
	await press(arrange);
	await press(page.getByRole('tab', { name: 'Actions', exact: true }).first());
	const rowNames = () => page.locator('main .row-grip').evaluateAll((gs) => gs.map((g) => g.id));
	const order0 = await rowNames();
	const firstRow = page.locator('main .row-grip').first().locator('xpath=..');
	const cell = firstRow.locator('button, [tabindex="0"]').first();
	await cell.focus();
	await page.keyboard.press('Alt+ArrowDown');
	await page.waitForTimeout(300);
	const order1 = await rowNames();
	check(
		'Alt+ArrowDown moves a row',
		order1[0] === order0[1] && order1[1] === order0[0],
		`${order0.slice(0, 2)} -> ${order1.slice(0, 2)}`,
	);
	const focusedRow = await page.evaluate(
		() => document.activeElement?.closest('*:has(> .row-grip)')?.querySelector('.row-grip')?.id,
	);
	check('focus follows the moved row', focusedRow === order0[0], focusedRow ?? 'none');
	await page.keyboard.press('Alt+ArrowUp');
	await page.waitForTimeout(300);
	check('Alt+ArrowUp puts it back', JSON.stringify(await rowNames()) === JSON.stringify(order0));

	// a pinned feature keeps its star outside Arrange (P23), and one press unpins it. The features
	// are a tab of the Character panel, which is the phone's Bio
	await press(
		page
			.getByRole('tab', { name: p.tablist === '.phone-tabs' ? 'Bio' : 'Character', exact: true })
			.first(),
	);
	const featuresTab = page.locator('#character-tab-features');
	if ((await featuresTab.getAttribute('aria-selected')) !== 'true') await press(featuresTab);
	await press(page.locator('main button[aria-label="Pin above the rest"]').first());
	await press(arrange);
	const stars = page.locator('main button.feature-pin');
	check(
		'done: the pinned feature keeps its star',
		(await stars.count()) === 1,
		`${await stars.count()}`,
	);
	await press(stars.first());
	check(
		'one press outside Arrange unpins it',
		(await stars.count()) === 0,
		`${await stars.count()}`,
	);
	await ctx.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
