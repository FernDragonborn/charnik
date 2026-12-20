import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { provenance, CONTROL_HINT_DWELL_MS, HINT_WARM_MS } from './provenance';
import { watchInputModality } from '#lib/stores/input-modality.svelte.ts';

/** A value on the page, as any sheet renders one: a plain element, not a control. */
function mountValue(): HTMLElement {
	const node = document.createElement('div');
	node.textContent = '15';
	document.body.append(node);
	return node;
}

const popover = () => document.querySelector('.provenance-popover');
const isOpen = () => popover()?.classList.contains('is-open') === true;
const enter = (node: HTMLElement) => node.dispatchEvent(new Event('pointerenter'));
const leave = (node: HTMLElement) => node.dispatchEvent(new Event('pointerleave'));
const escape = (node: HTMLElement) =>
	node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

describe('provenance (ui.md ▸ UX pattern contract, rule 3)', () => {
	let cleanup: (() => void) | undefined;
	beforeEach(() => {
		document.body.innerHTML = '';
	});
	afterEach(() => {
		cleanup?.();
		cleanup = undefined;
	});

	it("stands above the value after a finger's press, under it after a mouse's", () => {
		const node = mountValue();
		node.style.cssText = 'position: fixed; top: 300px; left: 100px';
		cleanup = provenance(node, 'Armor +11')?.destroy;
		const stop = watchInputModality();
		/** Where the hint was put, as its style says — its box is still settling as it opens. */
		const tipTopFrom = (pointerType: string) => {
			document.dispatchEvent(new PointerEvent('pointerdown', { pointerType }));
			enter(node);
			const top = parseFloat(
				popover()
					?.getAttribute('style')
					?.match(/top: ([\d.]+)px/)?.[1] ?? 'NaN',
			);
			leave(node);
			return top;
		};
		const at = node.getBoundingClientRect();
		expect(tipTopFrom('touch')).toBeLessThan(at.top);
		expect(tipTopFrom('mouse')).toBeGreaterThan(at.bottom);
		stop();
	});

	it('makes the value focusable and describes it, so a keyboard reaches the breakdown', () => {
		const node = mountValue();
		cleanup = provenance(node, 'Armor +11, DEX +1')?.destroy;
		expect(node.tabIndex).toBe(0);
		const description = document.getElementById(node.getAttribute('aria-describedby') ?? '');
		expect(description?.textContent).toBe('Armor +11, DEX +1');
	});

	it('shows on hover AND on focus — the half `title` could never do', () => {
		const node = mountValue();
		cleanup = provenance(node, 'Armor +11')?.destroy;

		enter(node);
		expect(isOpen()).toBe(true);
		expect(popover()?.textContent).toBe('Armor +11');
		leave(node);
		expect(isOpen()).toBe(false);

		node.focus();
		expect(isOpen()).toBe(true);
		node.blur();
		expect(isOpen()).toBe(false);
	});

	it('Escape dismisses a popover that is in the way, without moving focus', () => {
		const node = mountValue();
		cleanup = provenance(node, 'Armor +11')?.destroy;
		node.focus();
		expect(isOpen()).toBe(true);
		escape(node);
		expect(isOpen()).toBe(false);
		expect(document.activeElement).toBe(node);
	});

	it('a focused value below the fold keeps the popover its own scroll-into-view would close', async () => {
		const spacer = document.createElement('div');
		spacer.style.height = `${window.innerHeight * 3}px`;
		document.body.append(spacer);
		const node = mountValue();
		cleanup = provenance(node, 'Armor +11')?.destroy;

		const scrolled = new Promise((resolve) =>
			window.addEventListener('scroll', resolve, { once: true }),
		);
		node.focus();
		await scrolled;
		expect(window.scrollY).toBeGreaterThan(0);
		expect(isOpen()).toBe(true);
		// it followed the value rather than standing where the value was before the scroll
		const tip = popover()?.getBoundingClientRect();
		const at = node.getBoundingClientRect();
		expect(
			Math.abs((tip?.bottom ?? 0) - at.top) < 12 || Math.abs((tip?.top ?? 0) - at.bottom) < 12,
		).toBe(true);

		// scrolled off screen, there is nothing left for it to stand beside
		const away = new Promise((resolve) =>
			window.addEventListener('scroll', resolve, { once: true }),
		);
		window.scrollTo(0, 0);
		await away;
		expect(isOpen()).toBe(false);
	});

	it('a hovered value closes on scroll: the pointer no longer rests on it', async () => {
		const spacer = document.createElement('div');
		spacer.style.height = `${window.innerHeight * 3}px`;
		const node = mountValue();
		document.body.append(spacer);
		cleanup = provenance(node, 'Armor +11')?.destroy;
		enter(node);
		expect(isOpen()).toBe(true);
		const scrolled = new Promise((resolve) =>
			window.addEventListener('scroll', resolve, { once: true }),
		);
		window.scrollTo(0, 40);
		await scrolled;
		expect(isOpen()).toBe(false);
	});

	it('empty provenance is no provenance: no tab stop, no description, nothing to open', () => {
		const node = mountValue();
		const handle = provenance(node, '');
		cleanup = handle?.destroy;
		expect(node.hasAttribute('tabindex')).toBe(false);
		expect(node.hasAttribute('aria-describedby')).toBe(false);
		enter(node);
		expect(isOpen()).toBe(false);

		// the sheet that explains the value can arrive after the value does
		handle?.update?.('Base +10');
		expect(node.tabIndex).toBe(0);
		enter(node);
		expect(isOpen()).toBe(true);
	});

	it('a content row’s prose is rendered as Markdown, sanitized, and described in plain words', () => {
		const node = mountValue();
		cleanup = provenance(node, {
			markdown: 'Regain **2d6** Hit Points.\n\n<img src=x onerror="window.pwned = 1">',
		})?.destroy;
		enter(node);
		expect(popover()?.classList.contains('is-prose')).toBe(true);
		expect(popover()?.querySelector('strong')?.textContent).toBe('2d6');
		expect(popover()?.querySelector('[onerror]')).toBeNull();
		const description = document.getElementById(node.getAttribute('aria-describedby') ?? '');
		expect(description?.textContent).toBe('Regain 2d6 Hit Points.');
	});

	it('a plain string is never read as markup, and takes the prose class back off', () => {
		const node = mountValue();
		const handle = provenance(node, { markdown: '**bold**' });
		cleanup = handle?.destroy;
		enter(node);
		handle?.update?.('<b>AC</b> **13**');
		expect(popover()?.classList.contains('is-prose')).toBe(false);
		expect(popover()?.querySelector('b')).toBeNull();
		expect(popover()?.textContent).toBe('<b>AC</b> **13**');
	});

	// The ⓘ of an effect: prose somebody wants to keep in front of them and copy from.
	describe('a trigger that pins', () => {
		const prose = { markdown: 'You have **Advantage** on the roll.', pin: true };
		function mountInfo(): HTMLButtonElement {
			const button = document.createElement('button');
			button.textContent = 'ⓘ';
			document.body.append(button);
			return button;
		}
		const isPinned = () => popover()?.classList.contains('is-pinned') === true;

		it('opens on hover like any other, and a press keeps it through leave and blur', () => {
			const info = mountInfo();
			cleanup = provenance(info, prose)?.destroy;
			expect(info.getAttribute('aria-expanded')).toBe('false');
			enter(info);
			expect(isOpen()).toBe(true);
			expect(isPinned()).toBe(false);
			info.click();
			leave(info);
			info.dispatchEvent(new FocusEvent('focusout'));
			expect(isOpen()).toBe(true);
			expect(isPinned()).toBe(true);
			expect(info.getAttribute('aria-expanded')).toBe('true');
		});

		it('a press inside it is a selection; a press outside, or Escape, lets it go', () => {
			const info = mountInfo();
			const elsewhere = mountValue();
			cleanup = provenance(info, prose)?.destroy;
			info.click();
			popover()
				?.querySelector('strong')
				?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
			expect(isPinned()).toBe(true);
			elsewhere.click();
			expect(isOpen()).toBe(false);
			expect(info.getAttribute('aria-expanded')).toBe('false');

			info.click();
			expect(isPinned()).toBe(true);
			document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
			expect(isOpen()).toBe(false);
		});

		it('a second press on the trigger lets it go, and a value passing under the pointer does not take it', () => {
			const info = mountInfo();
			const other = mountValue();
			cleanup = provenance(info, prose)?.destroy;
			const otherCleanup = provenance(other, 'Armor +11')?.destroy;
			info.click();
			enter(other);
			expect(popover()?.textContent).toContain('Advantage');
			info.click();
			expect(isOpen()).toBe(false);
			enter(other);
			expect(popover()?.textContent).toBe('Armor +11');
			otherCleanup?.();
		});
	});

	describe('a hint on a CONTROL waits for the pointer to rest, then the next opens at once', () => {
		const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
		const mountButton = (name: string) => {
			const button = document.createElement('button');
			button.setAttribute('aria-label', name);
			document.body.append(button);
			return button;
		};
		// the warm window is the page's, not a test's: the popover an earlier test closed still counts
		beforeEach(() => wait(HINT_WARM_MS + 50));

		it('a pointer crossing a control opens nothing; resting on it opens its hint', async () => {
			const theme = mountButton('Theme');
			cleanup = provenance(theme, 'Theme')?.destroy;
			enter(theme);
			expect(isOpen()).toBe(false);
			leave(theme);
			await wait(CONTROL_HINT_DWELL_MS + 50);
			expect(isOpen()).toBe(false); // it left before the dwell ran out

			enter(theme);
			await wait(CONTROL_HINT_DWELL_MS + 50);
			expect(isOpen()).toBe(true);
		});

		it('while one hint is up, or just gone, the neighbour opens with no dwell', async () => {
			const theme = mountButton('Theme');
			const language = mountButton('Language');
			const themeCleanup = provenance(theme, 'Theme')?.destroy;
			cleanup = provenance(language, 'Language')?.destroy;
			enter(theme);
			await wait(CONTROL_HINT_DWELL_MS + 50);
			leave(theme);
			enter(language);
			expect(popover()?.textContent).toBe('Language');
			expect(isOpen()).toBe(true);

			leave(language);
			await wait(HINT_WARM_MS + 100);
			enter(theme);
			expect(isOpen()).toBe(false); // cold again: the dwell is back
			themeCleanup?.();
		});

		it('focus never waits, and a value never waits', () => {
			const theme = mountButton('Theme');
			const themeCleanup = provenance(theme, 'Theme')?.destroy;
			theme.focus();
			expect(isOpen()).toBe(true);
			theme.blur();
			themeCleanup?.();

			const node = mountValue();
			cleanup = provenance(node, 'Armor +11')?.destroy;
			enter(node);
			expect(isOpen()).toBe(true);
		});

		it('a hint that is the control’s own name is not also its description', () => {
			const theme = mountButton('Theme');
			cleanup = provenance(theme, 'Theme')?.destroy;
			expect(theme.hasAttribute('aria-describedby')).toBe(false);
		});
	});

	it('leaves a control the tab stop it already had, and gives back what it took', () => {
		const button = document.createElement('button');
		document.body.append(button);
		const handle = provenance(button, 'Armor +11');
		expect(button.hasAttribute('tabindex')).toBe(false); // a button is already reachable

		const node = mountValue();
		const own = provenance(node, 'Armor +11');
		own?.destroy?.();
		expect(node.hasAttribute('tabindex')).toBe(false);
		expect(node.hasAttribute('aria-describedby')).toBe(false);
		handle?.destroy?.();
	});
});
