<script lang="ts">
	import { focusBack } from '#lib/stores/input-modality.svelte.ts';
	import { spendDismissingPress } from '#lib/actions/spendDismissingPress.ts';
	import { FOCUSABLE } from '#lib/actions/trapFocus.ts';
	// The popup a combat menu opens in: where it stands, how it takes the focus and lets it go. What is
	// in it is a component of its own under menus/, sharing the look in styles/combat-menu.css.
	import { _ } from '#lib/i18n/index.ts';
	import { dismissOnEscape } from '#lib/actions/dismissOnEscape.ts';
	import '#lib/styles/combat-menu.css';
	import { combat } from './combat-view-model.svelte';
	import DiceTray from './menus/DiceTray.svelte';
	import RollLog from './menus/RollLog.svelte';
	import ActionsViewMenu from './menus/ActionsViewMenu.svelte';
	import AddStateMenu from './menus/AddStateMenu.svelte';
	import AmmunitionMenu from './menus/AmmunitionMenu.svelte';
	import CustomEffectMenu from './menus/CustomEffectMenu.svelte';
	import EnchantWeaponMenu from './menus/EnchantWeaponMenu.svelte';
	import ExperienceMenu from './menus/ExperienceMenu.svelte';
	import FeaturesViewMenu from './menus/FeaturesViewMenu.svelte';
	import InventoryViewMenu from './menus/InventoryViewMenu.svelte';
	import PassiveSkillsMenu from './menus/PassiveSkillsMenu.svelte';
	import RestMenu from './menus/RestMenu.svelte';
	import RestoreMenu from './menus/RestoreMenu.svelte';
	import RowMenu from './menus/RowMenu.svelte';
	import UpcastMenu from './menus/UpcastMenu.svelte';
	import { playLayout, PLAY_LAYOUT } from './play-layout.svelte';
	import { phoneDrawer } from '#lib/actions/phoneDrawer.ts';

	const overlay = $derived(combat.overlay);
	const rowMenu = $derived(combat.menus.rowMenu);

	let popEl = $state<HTMLDivElement>();
	/** On the phone a menu opens as a drawer along the bottom edge (PHONE-DRAWER), placed by its style. */
	const drawer = $derived(playLayout.current === PLAY_LAYOUT.phone);
	const closeMenu = (): void => {
		combat.overlay = null;
	};
	let pos = $state<{
		top: number;
		left: number | null;
		right: number | null;
		/** How tall the menu may be where it currently sits. */
		maxHeight: number;
	}>({
		top: 0,
		left: 0,
		right: null,
		maxHeight: 0,
	});
	/** The floor the height cap will not shrink past — about six rows, so a menu that runs out of room
	 *  is still a list rather than a peephole. Below it the menu overflows instead of shrinking
	 *  further, which is the better trade: that only happens with the anchor almost at the bottom
	 *  edge, where a taller menu hanging a little is easier to read than a short one that scrolls. */
	const MIN_MENU_HEIGHT = 240;

	/**
	 * Where the dropdown sits, in viewport coordinates: under its button, re-measured from it. A menu
	 * opened with NO button (the tray seam's centered one) keeps the placement it was given.
	 *
	 * `clamp` is for PLACING it — a menu opened near the bottom edge is pulled up so it fits. It is
	 * deliberately off while following a scroll: clamping there would pin the menu to the top of the
	 * screen while the button it belongs to scrolled away underneath, which is a menu pointing at
	 * nothing. It scrolls off with its button instead.
	 *
	 * The HEIGHT is capped in BOTH modes, which is a different job from the clamp and the reason a
	 * menu could still end up cut off at the bottom: hiding a row shortens the panel behind it, which
	 * moves the anchor without the menu's own size changing, so neither the resize observer nor the
	 * open-time clamp fired — only the scroll follow, which did not clamp. Capping the height instead
	 * of the top cannot pin the menu anywhere: it just stops it being taller than the room it has.
	 */
	function place(clamp: boolean): void {
		if (!overlay || !popEl || drawer) return;
		const margin = 8;
		const viewportWidth = document.documentElement.clientWidth;
		const r = overlay.anchor?.getBoundingClientRect();
		// which EDGE it hangs from was decided when it opened; only the measurement is redone
		let left = r && overlay.left != null ? r.left : overlay.left;
		let right = r && overlay.right != null ? viewportWidth - r.right : overlay.right;
		let top = r ? r.bottom + 6 : overlay.top;
		// a bar fixed along the bottom (the phone's tabs) is not room a menu may cover
		const floor =
			document.querySelector('[data-bottom-bar]')?.getBoundingClientRect().top ??
			window.innerHeight;
		if (clamp) {
			// the same reasoning on the other axis: the menu is 300px wide, so a button anywhere near an
			// edge hangs it off the screen — which a phone viewport hits with almost every button
			const furthest = viewportWidth - margin - popEl.offsetWidth;
			if (left != null) left = Math.max(margin, Math.min(left, furthest));
			if (right != null) right = Math.max(margin, Math.min(right, furthest));
			// the content's own height, not the box's: the box is capped, so it cannot say it outgrew it
			const height = popEl.scrollHeight;
			if (top + height > floor - margin) top = floor - margin - height;
			if (top < margin) top = margin;
		}
		pos = {
			top,
			left,
			right,
			maxHeight: Math.max(MIN_MENU_HEIGHT, floor - margin - top),
		};
	}

	/**
	 * The two things an open dropdown listens for.
	 *
	 * It TRAVELS with its button: re-placed on scroll (capture phase — `main` is the scroll region,
	 * not the window, so a bubbling listener would never hear it) rather than closed by one, because a
	 * menu that vanishes the moment you scroll to look at what it is about is a menu you open twice.
	 *
	 * And it CLOSES on a pointer outside it. That used to be a full-screen transparent catcher, which
	 * quietly ate the wheel: a fixed element's scroll parent is the viewport, and the viewport does not
	 * scroll in this app — so the page froze under every open menu, and the old fix for THAT was to
	 * close on wheel. A listener blocks nothing.
	 */
	$effect(() => {
		if (!overlay || !popEl) return;
		place(true);
		// the menu's OWN list scrolling is no reason to move it: that is the reader inside it
		const follow = (e: Event) => {
			if (!(e.target instanceof Node && popEl?.contains(e.target))) place(false);
		};
		const reflow = () => place(true);
		const closeOnOutside = (e: PointerEvent) => {
			const t = e.target as Node;
			if (popEl?.contains(t) || overlay.anchor?.contains(t)) return;
			spendDismissingPress(e);
			combat.overlay = null;
		};
		// The first place() measures a menu whose body has not laid out yet, so the clamp above ran
		// against a height of nothing and a tall menu still hung off the bottom. The same observer
		// covers a menu that RESIZES while open — the add-effect list shortens as its filter narrows.
		const refit = new ResizeObserver(reflow);
		refit.observe(popEl);
		// and what is in it: a box at its height cap does not change size when its content grows
		for (const child of popEl.children) refit.observe(child);
		window.addEventListener('scroll', follow, true);
		window.addEventListener('resize', reflow);
		window.addEventListener('pointerdown', closeOnOutside, true);
		return () => {
			refit.disconnect();
			window.removeEventListener('scroll', follow, true);
			window.removeEventListener('resize', reflow);
			window.removeEventListener('pointerdown', closeOnOutside, true);
		};
	});

	/*
	 * A combat menu is a POPUP that takes the focus and lets it go, not a modal (internals/ui.md ▸
	 * Accessibility): it opens with the focus inside, and closes once the focus
	 * LANDS outside it — Tab out of its last control. A press on nothing focusable is closeOnOutside's
	 * to judge, so only a real element taking the focus counts here.
	 */
	$effect(() => {
		if (!overlay || !popEl) return;
		const pop = popEl;
		const anchor = overlay.anchor;
		// a menu whose point is typing names the field to start in (`data-first-focus`): the dice tray
		// opens with the caret in its line, not on its first die button
		if (!pop.contains(document.activeElement)) {
			// Start at the log itself so inspecting an entry is a separate choice.
			const start =
				overlay.kind === 'log'
					? pop
					: (pop.querySelector<HTMLElement>('[data-first-focus]') ??
						pop.querySelector<HTMLElement>(FOCUSABLE) ??
						pop);
			start.focus();
		}
		// whether the focus is in here, followed by events: by the time this effect is torn down the
		// menu may already be gone from the page, taking the focus with it
		let holdsFocus = pop.contains(document.activeElement);
		const focusIn = () => (holdsFocus = true);
		const closeOnFocusLeaving = (e: FocusEvent) => {
			const to = e.relatedTarget;
			// focus going nowhere — the control under it removed, a click on nothing — has not left
			if (!(to instanceof Node) || pop.contains(to)) return;
			holdsFocus = false;
			if (!anchor?.contains(to)) combat.overlay = null;
		};
		pop.addEventListener('focusin', focusIn);
		pop.addEventListener('focusout', closeOnFocusLeaving);
		const trigger = overlay.returnFocus ?? anchor;
		return () => {
			pop.removeEventListener('focusin', focusIn);
			pop.removeEventListener('focusout', closeOnFocusLeaving);
			// a menu that closes with the focus inside it — an Enter that applied it — hands the focus
			// back to what opened it, rather than letting it fall to the page
			if (!holdsFocus) return;
			requestAnimationFrame(() => {
				const lost = document.activeElement === document.body || !document.activeElement;
				if (lost && trigger?.isConnected) focusBack(trigger, { preventScroll: true });
			});
		};
	});

	/** Escape closes the menu and hands the focus back to what opened it. */
	function closeToTrigger(): void {
		const trigger = combat.overlay?.returnFocus ?? combat.overlay?.anchor;
		combat.overlay = null;
		focusBack(trigger);
	}
	function escapeMenu(): void {
		if (!popEl?.querySelector('.own-words textarea')) closeToTrigger();
	}
</script>

{#if overlay}
	<!-- the context-menu key opens a row's menu on keydown, and the browser then sends its own
	     contextmenu to wherever the focus went: here, where its menu would stand over ours -->
	<div
		bind:this={popEl}
		class:popup={!drawer}
		class:wide={!drawer && overlay.kind === 'log'}
		class:dice-tray={!drawer && overlay.kind === 'dice'}
		role="dialog"
		tabindex="-1"
		aria-label={overlay.kind === 'log'
			? $_('combat.log.rollLog')
			: overlay.kind === 'row'
				? rowMenu?.title
				: undefined}
		style={drawer
			? undefined
			: `top:${pos.top}px; max-height:min(72vh, ${pos.maxHeight}px); ${
					pos.left != null ? `left:${pos.left}px` : `right:${pos.right}px`
				}`}
		use:phoneDrawer={drawer ? closeMenu : null}
		use:dismissOnEscape={escapeMenu}
		oncontextmenu={(event) => event.preventDefault()}
	>
		{#if overlay.kind === 'dice'}
			<DiceTray />
		{:else if overlay.kind === 'log'}
			<RollLog />
		{:else}
			<div class="combat-menu">
				{#if overlay.kind === 'restore'}
					<RestoreMenu />
				{:else if overlay.kind === 'experience'}
					<ExperienceMenu />
				{:else if overlay.kind === 'addstate'}
					<AddStateMenu />
				{:else if overlay.kind === 'customeffect'}
					<CustomEffectMenu />
				{:else if overlay.kind === 'showhide'}
					<ActionsViewMenu />
				{:else if overlay.kind === 'featuresview'}
					<FeaturesViewMenu />
				{:else if overlay.kind === 'row' && rowMenu}
					<RowMenu {rowMenu} {closeToTrigger} />
				{:else if overlay.kind === 'pinskills'}
					<PassiveSkillsMenu />
				{:else if overlay.kind === 'upcast'}
					<UpcastMenu {closeToTrigger} />
				{:else if overlay.kind === 'enchantweapon'}
					<EnchantWeaponMenu />
				{:else if overlay.kind === 'ammo'}
					<AmmunitionMenu />
				{:else if overlay.kind === 'inventoryview'}
					<InventoryViewMenu />
				{:else if overlay.kind === 'restshort' || overlay.kind === 'restlong'}
					<RestMenu kind={overlay.kind === 'restshort' ? 'short' : 'long'} />
				{/if}
			</div>
		{/if}
	</div>
{/if}

<style>
	/* overlays — d-menus popover language */
	.popup {
		position: fixed;
		width: min(300px, calc(100vw - 1.5rem));
		/* the ceiling; the room actually available comes from `place` as an inline max-height */
		max-height: 72vh;
		overflow: auto;
		z-index: 51;
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-lg);
		box-shadow: 0 18px 40px var(--color-overlay);
		padding-bottom: var(--space-1-5);
	}
	/* the roll log's row does not fit the menu width — at 300px the d20 pair wrapped, which drew as a
	   two-line blob. The row is the fixed thing here (it is the same RollRow everywhere); the menu is
	   what gives, and it gives more since a roll became two labelled boxes: at 360px a crit's pool
	   started folding into a four-wide column of dice. */
	.popup.wide {
		width: min(440px, calc(100vw - 1.5rem));
	}
	/* the roller is a two-line tray with a header of dice buttons — at 300px the header wrapped onto
	   three rows and a damage line with two types had nowhere to go. Same reasoning as the log above:
	   the content is the fixed thing, the menu is what gives. */
	.popup.dice-tray {
		width: min(560px, calc(100vw - 1.5rem));
		/* the tray is two CARDS with a gap between them, each carrying its own edge and shadow — so the
		   dropdown behind them draws nothing, or the gap would show a third surface through it. It keeps
		   its padding, though: this box still scrolls, so a shadow cast outside it is a shadow clipped
		   flat against its edge — the room has to be INSIDE. */
		background: transparent;
		border: 0;
		box-shadow: none;
		padding: var(--space-1) var(--space-4) var(--space-4-5);
	}
</style>
