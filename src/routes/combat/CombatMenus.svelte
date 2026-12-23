<script lang="ts">
	import { focusBack } from '#lib/stores/input-modality.svelte.ts';
	import { spendDismissingPress } from '#lib/actions/spendDismissingPress.ts';
	import { ROLL_SWING } from '#lib/combat/row-menu.ts';
	import { detectPlatform, Platform } from '#lib/storage/platform.ts';
	import { FOCUSABLE } from '#lib/actions/trapFocus.ts';
	// Anchored dropdown menus dispatcher (temp HP, level-up, add-state, custom-effect, show/hide,
	// pin-skills, spellbook). The heavier dice-tray + roll-log bodies are their own
	// components under menus/. Reads the shared `combat` view-model.
	import { foldForSearch } from '#lib/util/search-fold.ts';
	import { walkOptions } from '#lib/util/option-walk.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { takeFocus } from '#lib/actions/takeFocus.ts';
	import { dismissOnEscape } from '#lib/actions/dismissOnEscape.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { submitOnEnter } from '#lib/actions/submitOnEnter.ts';
	import { combat } from './combat-view-model.svelte';
	import EyeIcon from '#lib/components/EyeIcon.svelte';
	import DiceIcon from '#lib/components/DiceIcon.svelte';
	import OwnWords from '#lib/components/OwnWords.svelte';
	import DiceTray from './menus/DiceTray.svelte';
	import RollLog from './menus/RollLog.svelte';
	import { SKILL_ABILITY, type SkillId } from '#lib/character/derive.ts';
	import { titleCase, ABIL, MOD_TARGETS, modTargetKey, attackName } from '#lib/combat/helpers.ts';
	import { sanitizeHtml } from '#lib/content/markdown.ts';
	import Switch from '#lib/components/Switch.svelte';
	import { COINS } from '#lib/rules/currency.ts';
	import { FEATURE_PRESET } from '#lib/character/features.ts';
	import { ACTION_PRESET } from '#lib/combat/actions.ts';
	import { localizedName } from '#lib/content/detail.ts';
	import { poolCastLevel } from '#lib/play/cast.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { playLayout, PLAY_LAYOUT } from './play-layout.svelte';
	import { phoneDrawer } from '#lib/actions/phoneDrawer.ts';

	const overlay = $derived(combat.overlay);
	const rowMenu = $derived(combat.menus.rowMenu);
	const desktop = detectPlatform() === Platform.Desktop;
	const actions = $derived(combat.actions);
	const hiddenActions = $derived(combat.hiddenActions);
	const passiveSkills = $derived(combat.passiveSkills);
	const { setTempHp, togglePassive } = combat;
	const { addCustomModifier } = combat.effects;

	/** The add-state menu's own filter. The catalog is user-extendable content AND now holds the
	 *  conditions too, so the box beside it is the only way the list stays navigable at size. */
	let stateQuery = $state('');
	// a menu opens on an empty search: what was typed last time is not what is looked for now
	$effect(() => {
		if (overlay?.kind !== 'addstate') stateQuery = '';
	});
	const matchingStates = $derived.by(() => {
		const q = foldForSearch(stateQuery.trim());
		return q
			? combat.effects.stateCatalog.filter((p) => foldForSearch(p.label).includes(q))
			: combat.effects.stateCatalog;
	});
	/** The state the arrows stand on, walked from the search box; Enter is its click (ui.md §5). */
	let stateHighlight = $state<string | null>(null);
	const stateKey = (p: (typeof matchingStates)[number]) => p.conditionId ?? p.ref ?? p.label;
	function walkStates(event: KeyboardEvent): void {
		walkOptions(event, {
			ids: matchingStates.map(stateKey),
			previewId: stateHighlight,
			onpreview: (id) => (stateHighlight = id),
			onenter: (id) => {
				const state = matchingStates.find((p) => stateKey(p) === id);
				if (state) combat.effects.toggleState(state);
			},
			jumpKeys: false,
		});
	}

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

<!-- one Hit-Die size with a stepper: the short rest spends them, the long rest (SRD 5.1) chooses
     which come back, and both ask "how many of THIS size" the same way -->
{#snippet restOptions(kind: 'short' | 'long')}
	{#each combat.rests.optionGroups(kind) as group (group.row.id)}
		<label class="field rest-choice">
			<span>{localizedName(group.row, app.activeLocale)}</span>
			<select bind:value={combat.rests.optionPicks[group.row.id]}>
				<option value="">{$_('combat.menu.restKeepCurrent')}</option>
				{#each group.options as option (option.effectiveId)}
					<option value={option.id}>{localizedName(option, app.activeLocale)}</option>
				{/each}
			</select>
		</label>
	{/each}
{/snippet}

{#snippet hitDieRow(row: {
	die: string;
	count: string;
	picked: number;
	canMore: boolean;
	step: (delta: number) => void;
	slot?: boolean;
})}
	<div class="hitdice-row">
		<span class="hitdice-name">{row.die} <small>{row.count}</small></span>
		<div class="hitdice-steppers">
			<button class="pill-btn" disabled={row.picked <= 0} onclick={() => row.step(-1)}>
				<Icon
					name="minus"
					size={12}
					label={$_(row.slot ? 'combat.menu.slotFewer' : 'combat.menu.dieFewer')}
				/>
			</button>
			<span class="hitdice-pick">{row.picked}</span>
			<button class="pill-btn" disabled={!row.canMore} onclick={() => row.step(1)}>
				<Icon
					name="plus"
					size={12}
					label={$_(row.slot ? 'combat.menu.slotMore' : 'combat.menu.dieMore')}
				/>
			</button>
		</div>
	</div>
{/snippet}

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
		{:else if overlay.kind === 'restore'}
			<!-- healing and temporary hit points: ONE number, Heal on Enter, Temp HP beside it -->
			<form
				class="menu-panel"
				onsubmit={(event) => {
					event.preventDefault();
					combat.heal();
				}}
			>
				<div class="popup-heading eyebrow" style="border: 0">{$_('combat.hp.hitPoints')}</div>
				<div class="field">
					<!-- the popover exists to take this number, so the caret is already in it -->
					<input
						type="number"
						min="0"
						use:takeFocus
						bind:value={combat.healAmount}
						aria-label={$_('combat.hp.hpAmount')}
					/>
					<button type="submit" class="submit-btn">{$_('combat.hp.heal')}</button>
					<button type="button" class="submit-btn ghost" onclick={setTempHp}>
						{$_('combat.hp.tempHp')}
					</button>
				</div>
				<p class="note">{$_('combat.menu.tempHpNote')}</p>
			</form>
		{:else if overlay.kind === 'experience'}
			<div class="menu-panel" use:submitOnEnter={combat.experience.add}>
				<div class="popup-heading eyebrow" style="border: 0">{$_('combat.menu.xpTitle')}</div>
				<div class="coin-weight">
					<Switch
						on={combat.experience.mode === 'xp'}
						title={$_('combat.menu.xpTrack')}
						onclick={() =>
							combat.experience.setMode(combat.experience.mode === 'xp' ? 'milestone' : 'xp')}
					/>
					<span class="main">{$_('combat.menu.xpTrack')}</span>
				</div>
				{#if combat.experience.mode === 'xp'}
					<div class="field">
						<input
							type="number"
							aria-label={$_('combat.menu.xpGain')}
							bind:value={combat.experience.gain}
						/>
						<button class="submit-btn" onclick={combat.experience.add}>
							{$_('combat.menu.xpAdd')}
						</button>
					</div>
				{/if}
				<p class="note">
					{$_(combat.experience.mode === 'xp' ? 'combat.menu.xpNote' : 'combat.menu.milestoneNote')}
				</p>
			</div>
		{:else if overlay.kind === 'addstate'}
			<div class="search">
				<span class="search-icon"><Icon name="search" size={13} /></span><input
					placeholder={$_('combat.menu.searchStates')}
					bind:value={stateQuery}
					oninput={() => (stateHighlight = matchingStates[0] ? stateKey(matchingStates[0]) : null)}
					onkeydown={walkStates}
				/>
			</div>
			<!-- ONE list, ONE row shape: a condition the rules name and a buff a player adds are one
			     content type, one act, and — since neither can be held twice — one control. The duration is
			     NOT set here: it belongs to the effect once it is on you, where the panel already edits it,
			     and a second owner here is what put "10 rds" on a row that ships none. -->
			<!-- The menu never closes on a flip. Putting two states on yourself is one visit, and a click
			     that dismissed the surface it had just changed would make the same control behave two
			     ways. A row held from elsewhere is `aria-disabled`, never `disabled`: it has to take hover
			     and focus to say where to end it (ui.md ▸ rule 10), and the editor refuses the press. -->
			{#each matchingStates as p (stateKey(p))}
				{@const here = combat.effects.presenceOf(p)}
				{@const mine = here.owned.length > 0}
				{@const elsewhere = !mine && here.foreign.length > 0}
				<button
					class="menu-row"
					class:is-blocked={elsewhere}
					class:is-active={stateKey(p) === stateHighlight}
					aria-pressed={mine || elsewhere}
					aria-disabled={elsewhere ? true : undefined}
					use:provenance={elsewhere ? $_('combat.menu.stateHeldElsewhere') : ''}
					onclick={() => combat.effects.toggleState(p)}
				>
					<span class="main">{p.label}</span><span class="toggle-track" class:on={mine || elsewhere}
					></span>
				</button>
			{/each}
			<div class="divider-light"></div>
			<button
				class="menu-row"
				onclick={() => combat.overlay && (combat.overlay = { ...overlay, kind: 'customeffect' })}
			>
				<span class="main">
					<span class="effect-icon"><Icon name="pencil" size={11} /></span><b>
						{$_('combat.menu.customEffect')}
					</b>
				</span><span class="meta">{$_('combat.menu.customEffectMeta')}</span>
			</button>
		{:else if overlay.kind === 'customeffect'}
			<div class="menu-panel" use:submitOnEnter={addCustomModifier}>
				<div class="popup-heading eyebrow" style="border: 0">
					{$_('combat.menu.customModifier')}
				</div>
				<div class="modifier-row">
					<select
						class="modifier-target"
						bind:value={combat.effects.customModTarget}
						aria-label={$_('combat.menu.modifierTarget')}
					>
						{#each MOD_TARGETS as g (g.groupKey)}
							<optgroup label={$_(g.groupKey)}>
								{#each g.targets as target (target)}<option value={target}>
										{$_(modTargetKey(target))}
									</option>{/each}
							</optgroup>
						{/each}
					</select>
					<button
						class="modifier-sign"
						onclick={() =>
							(combat.effects.customModSign = combat.effects.customModSign === '+' ? '-' : '+')}
						use:provenance={$_('combat.menu.toggleSign')}
					>
						{combat.effects.customModSign}
					</button>
					<input
						class="modifier-amount"
						type="number"
						min="1"
						bind:value={combat.effects.customModAmount}
						aria-label={$_('combat.menu.amount')}
					/>
				</div>
				<div class="section eyebrow" style="padding-inline-start: 0">
					{$_('combat.menu.duration')}
				</div>
				<div class="dur-picker">
					<button
						class="dur-step"
						onclick={() =>
							(combat.effects.newEffectDuration = Math.max(
								0,
								combat.effects.newEffectDuration - 1,
							))}
					>
						<Icon name="minus" size={12} label={$_('combat.menu.roundsFewer')} />
					</button>
					<span class="dur-picker-val">
						{combat.effects.newEffectDuration > 0
							? `${combat.effects.newEffectDuration} ${$_('combat.menu.roundsShort')}`
							: $_('combat.menu.untilRemovedLong')}
					</span>
					<button class="dur-step" onclick={() => (combat.effects.newEffectDuration += 1)}>
						<Icon name="plus" size={12} label={$_('combat.menu.roundsMore')} />
					</button>
					<button
						class="dur-inf"
						class:on={combat.effects.newEffectDuration === 0}
						aria-pressed={combat.effects.newEffectDuration === 0}
						use:provenance={$_('combat.menu.untilRemovedTitle')}
						onclick={() => (combat.effects.newEffectDuration = 0)}
					>
						<Icon name="infinity" size={13} label={$_('combat.menu.untilRemoved')} />
					</button>
				</div>
				<div class="field">
					<input
						placeholder={$_('combat.menu.labelOptional')}
						bind:value={combat.effects.customEffectLabel}
						use:takeFocus
					/>
					<button class="submit-btn" onclick={addCustomModifier}>{$_('combat.menu.add')}</button>
				</div>
				<p class="note">
					<!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitizeHtml on the same value -->
					{@html sanitizeHtml(
						$_('combat.menu.customModNote', {
							values: {
								mod: `${combat.effects.customModSign}${Math.abs(combat.effects.customModAmount) || 1}`,
							},
						}),
					)}
				</p>
			</div>
		{:else if overlay.kind === 'log'}
			<RollLog />
		{:else if overlay.kind === 'showhide'}
			<div class="popup-heading eyebrow">
				{$_('combat.menu.whichActions')}<button
					class="icon-button"
					onclick={() => (combat.overlay = null)}
				>
					<Icon name="x" size={13} label={$_('combat.menu.close')} />
				</button>
			</div>
			<!-- like the features' presets: each WRITES the eyes below, so what it did reads back there -->
			<div class="view-presets">
				{#each Object.values(ACTION_PRESET) as preset (preset)}
					<button class="pill-btn" onclick={() => combat.applyActionPreset(preset)}>
						{$_(`combat.menu.actionsPreset.${preset}`)}
					</button>
				{/each}
			</div>
			{#each actions as a (a.id)}
				<button class="menu-row" onclick={() => combat.toggleActionHidden(a.id)}>
					<span class="passive-eye" class:on={!hiddenActions[a.id]}>
						<EyeIcon on={!hiddenActions[a.id]} />
					</span><span class="main">{$_(a.nameKey)}</span>{#if hiddenActions[a.id]}<span
							class="meta"
						>
							{$_('combat.menu.hidden')}
						</span>{/if}
				</button>
			{/each}
		{:else if overlay.kind === 'featuresview'}
			<div class="popup-heading eyebrow">
				{$_('combat.menu.whichFeatures')}<button
					class="icon-button"
					onclick={() => (combat.overlay = null)}
				>
					<Icon name="x" size={13} label={$_('combat.menu.close')} />
				</button>
			</div>
			<!-- The presets WRITE the eyes below rather than filtering past them, so there is one answer
			     to "is this shown" and a player can see and undo what a press did. -->
			<div class="view-presets">
				<button class="pill-btn" onclick={() => combat.featureView.applyPreset(FEATURE_PRESET.all)}>
					{$_('combat.menu.featuresAll')}
				</button>
				<button
					class="pill-btn"
					onclick={() => combat.featureView.applyPreset(FEATURE_PRESET.newest)}
				>
					{$_('combat.menu.featuresNewest')}
				</button>
				{#each combat.featureView.classes as className (className)}
					<button
						class="pill-btn"
						onclick={() => combat.featureView.applyPreset(FEATURE_PRESET.class, className)}
					>
						{className}
					</button>
				{/each}
			</div>
			{#each combat.featureView.newestFirst as f, i (`${f.row.effectiveId}:${i}`)}
				{@const id = f.row.effectiveId}
				<button class="menu-row" onclick={() => combat.featureView.toggleHidden(id)}>
					<span class="passive-eye" class:on={!combat.featureView.isHidden(id)}>
						<EyeIcon on={!combat.featureView.isHidden(id)} />
					</span><span class="main">
						{localizedName(f.row, app.activeLocale)}
					</span>{#if combat.featureView.isHidden(id)}<span class="meta">
							{$_('combat.menu.hidden')}
						</span>{/if}
				</button>
			{/each}
		{:else if overlay.kind === 'row' && rowMenu}
			<!-- a row's own menu (internals/ui.md ▸ Accessibility): what its number is made of, the roll's
			     swing, its pin, its article, its own acts — only what this row has -->
			<div class="popup-heading eyebrow">
				{rowMenu.title}<button class="icon-button" onclick={closeToTrigger}>
					<Icon name="x" size={13} label={$_('combat.menu.close')} />
				</button>
			</div>
			{#if rowMenu.why}<p class="row-why">{rowMenu.why}</p>{/if}
			{#if rowMenu.roll}
				{@const rollIt = rowMenu.roll}
				<div class="row-swing" role="group" aria-label={$_('combat.rowMenu.swing')}>
					<button
						class="pill-btn"
						onclick={(event) => {
							closeToTrigger();
							rollIt(ROLL_SWING.disadvantage, event);
						}}
					>
						<Icon name="chevron-down" size={13} />
						{$_('combat.rowMenu.disadvantage')}
					</button>
					<button
						class="pill-btn accent"
						onclick={(event) => {
							closeToTrigger();
							rollIt(ROLL_SWING.straight, event);
						}}
					>
						{$_('combat.rowMenu.roll')}
					</button>
					<button
						class="pill-btn"
						onclick={(event) => {
							closeToTrigger();
							rollIt(ROLL_SWING.advantage, event);
						}}
					>
						<Icon name="chevron-up" size={13} />
						{$_('combat.rowMenu.advantage')}
					</button>
				</div>
			{/if}
			{#if rowMenu.opensInTray}
				<!-- the menu does what the shortcut does, ON the row's own control: the tray it opens is
				     that control's tray, anchored under it, with nothing re-plumbed per row kind -->
				<button
					class="menu-row"
					onclick={() => {
						const row = combat.overlay?.anchor;
						closeToTrigger();
						if (row) combat.menus.openRowTray(row);
					}}
				>
					<DiceIcon />
					{$_('combat.rowMenu.openInTray')}<kbd class="menu-shortcut">
						{desktop ? 'Ctrl+D' : $_('combat.rowMenu.trayShortcut')}
					</kbd>
				</button>
			{/if}
			{#if rowMenu.pin}
				{@const pin = rowMenu.pin}
				<button
					class="menu-row"
					aria-pressed={pin.on}
					onclick={() => {
						closeToTrigger();
						pin.toggle();
					}}
				>
					<Icon name="star" size={13} fill={pin.on ? 'currentColor' : 'none'} />
					{$_(pin.on ? 'combat.rowMenu.unpin' : 'combat.rowMenu.pin')}
					{#if desktop}<kbd class="menu-shortcut">Ctrl+E</kbd>{/if}
				</button>
			{/if}
			{#if rowMenu.compendium}
				<a class="menu-row" href={rowMenu.compendium} onclick={() => (combat.overlay = null)}>
					<Icon name="book-open" size={13} />
					{$_('combat.rowMenu.compendium')}
				</a>
			{/if}
			{#if rowMenu.words}
				{#key rowMenu.words.rowId}
					<OwnWords {...rowMenu.words} inMenu />
				{/key}
			{/if}
			{#each rowMenu.acts ?? [] as act (act.label)}
				<button
					class="menu-row"
					class:is-gone={act.gone}
					onclick={(event) => {
						closeToTrigger();
						act.run(event);
					}}
				>
					{act.label}
				</button>
			{/each}
		{:else if overlay.kind === 'pinskills'}
			<div class="popup-heading eyebrow">
				{$_('combat.menu.passiveSenses')}<EyeIcon on={true} />{$_('combat.menu.legendShown')}<button
					class="icon-button"
					onclick={() => (combat.overlay = null)}
				>
					<Icon name="x" size={13} label={$_('combat.menu.close')} />
				</button>
			</div>
			<div class="pin-wrap">
				{#each ABIL as ab (ab)}
					{@const list = (Object.keys(SKILL_ABILITY) as SkillId[]).filter(
						(k) => SKILL_ABILITY[k] === ab,
					)}
					{#if list.length}
						<div class="category-block">
							<div class="section eyebrow">{$_(`abilityName.${ab}`)}</div>
							{#each list as skill (skill)}
								<button class="menu-row" onclick={() => togglePassive(skill)}>
									<span class="passive-eye" class:on={passiveSkills.includes(skill)}>
										<EyeIcon on={passiveSkills.includes(skill)} />
									</span><span class="skill-name">
										{$_(`skillName.${skill}`, { default: titleCase(skill) })}
									</span>
								</button>
							{/each}
						</div>
					{/if}
				{/each}
			</div>
		{:else if overlay.kind === 'upcast'}
			{@const r = combat.upcastSpell}
			{#if r}
				{@const compact = playLayout.current !== PLAY_LAYOUT.wide}
				<div class="popup-heading eyebrow" style="border: 0">
					{$_('combat.menu.upcastTitle', { values: { name: r.name } })}
					{#if compact}
						<button class="icon-button" onclick={closeToTrigger}>
							<Icon name="x" size={13} label={$_('combat.menu.close')} />
						</button>
					{/if}
				</div>
				<!-- a spell with ONE slot option does not list it (`castableSlots` is empty then), so the
				     implied cast is spelled out here — otherwise a pool would be the only row offered and
				     the ordinary way to cast would have disappeared behind the picker. -->
				{#if !compact && combat.casting.allowsSlots(r) && !combat.castableSlots(r).length}
					<button class="menu-row" onclick={(e) => combat.cast(r, e)}>
						<span class="main">
							{$_('combat.menu.slotLevelBase', { values: { level: r.level } })}
						</span>
					</button>
				{/if}
				{#each combat.castableSlots(r) as lvl (lvl)}
					{@const slot = combat.casting.slotReadings.find((reading) => reading.key === String(lvl))}
					{@const preview = compact
						? combat.casting.castReading(r, lvl, $_)
						: combat.castPreview(r, lvl)}
					<button
						class="menu-row"
						onclick={(e) => {
							closeToTrigger();
							combat.castAtSlot(lvl, e);
						}}
					>
						<span class="main">
							{$_(lvl === r.level ? 'combat.menu.slotLevelBase' : 'combat.menu.slotLevel', {
								values: { level: lvl },
							})}
						</span>
						{#if preview}<span class="meta">{preview}</span>{/if}
						{#if compact && slot}
							<span class="meta">
								{$_('combat.inventory.leftCount', { values: { count: slot.left } })}
							</span>
						{/if}
					</button>
				{/each}
				<!-- a Warlock multiclass pays with either kind of slot (SRD 5.1, Multiclassing ▸ Pact Magic) -->
				{@const pactLevel = combat.casting.castablePact(r)}
				{#if pactLevel !== null}
					<button class="menu-row" onclick={(e) => combat.casting.castWithPact(e)}>
						<span class="main">
							{$_('combat.menu.castFromPact', { values: { level: pactLevel } })}
						</span>
						{#if compact}<span class="meta">
								{combat.casting.castReading(r, pactLevel, $_)}
							</span>{/if}
					</button>
				{/if}
				<!-- FEAT-FREE-CAST: the other way to pay. A pool is offered, never chosen for the player —
				     nothing in the data says which pool a given spell may spend, and the feat's own text,
				     which the player is reading, does. -->
				{#each combat.castablePools(r) as pool (pool.id)}
					{@const level = poolCastLevel(pool, r)}
					<button class="menu-row" onclick={(e) => combat.castFromPool(pool.id, e)}>
						<span class="main">
							{$_('combat.menu.castFromPool', { values: { pool: pool.name } })}
						</span>
						<span class="meta">
							{#if level && level > r.level}
								{$_('combat.menu.slotLevel', { values: { level } })} ·
							{/if}
							{combat.resources.remainingFor(pool.id)}/{pool.max}
						</span>
					</button>
				{/each}
				<p class="note" style="padding: 6px 13px 2px">{$_('combat.menu.upcastNote')}</p>
			{/if}
		{:else if overlay.kind === 'enchantweapon'}
			{@const pending = combat.casting.enchanting}
			{#if pending}
				<div class="popup-heading eyebrow" style="border: 0">
					{$_('combat.menu.enchantTitle', { values: { name: pending.r.name } })}
				</div>
				{#each combat.casting.enchantableWeapons as weapon (weapon.id)}
					<button class="menu-row" onclick={(e) => combat.casting.enchantWith(weapon.id, e)}>
						<span class="main">{attackName(weapon, $_)}</span>
					</button>
				{/each}
			{/if}
		{:else if overlay.kind === 'ammo'}
			{@const pending = combat.inventory.shotPending}
			{#if pending}
				<div class="popup-heading eyebrow" style="border: 0">{$_('combat.menu.ammoTitle')}</div>
				{#each pending.stacks as stack (stack.entry.iid)}
					<button class="menu-row" onclick={() => combat.inventory.shootFrom(stack.entry.iid)}>
						<span class="main">{stack.name}</span>
						<span class="meta">×{stack.entry.qty}</span>
					</button>
				{/each}
			{/if}
		{:else if overlay.kind === 'inventoryview'}
			<div class="popup-heading eyebrow" style="border: 0">{$_('combat.menu.coinsTitle')}</div>
			{#each COINS as coin (coin.id)}
				<button class="menu-row" onclick={() => combat.inventory.toggleCoin(coin.id)}>
					<span class="passive-eye" class:on={combat.inventory.isCoinShown(coin.id)}>
						<EyeIcon on={combat.inventory.isCoinShown(coin.id)} />
					</span><span class="main">{$_(`coinNameLong.${coin.id}`)}</span>
					<span class="meta">{$_(`coinName.${coin.id}`)}</span>
				</button>
			{/each}
			<div class="coin-weight">
				<Switch
					on={combat.inventory.weighsCoins}
					title={$_('combat.menu.coinWeight')}
					onclick={combat.inventory.toggleCoinWeight}
				/>
				<span class="main">{$_('combat.menu.coinWeight')}</span>
			</div>
			<p class="note" style="padding: 2px 13px 6px">{$_('combat.menu.coinWeightNote')}</p>
			<div class="popup-heading eyebrow">{$_('combat.menu.ammunitionTitle')}</div>
			<div class="coin-weight">
				<Switch
					on={combat.inventory.tracksAmmunition}
					title={$_('combat.menu.trackAmmunition')}
					onclick={combat.inventory.toggleAmmunitionTracking}
				/>
				<span class="main">{$_('combat.menu.trackAmmunition')}</span>
			</div>
			<p class="note" style="padding: 2px 13px 6px">{$_('combat.menu.trackAmmunitionNote')}</p>
		{:else if overlay.kind === 'restshort'}
			<div class="popup-heading eyebrow" style="border: 0">
				{$_(
					combat.shortRestMode === 'dice' ? 'combat.menu.shortRestTitle' : 'combat.restKind.short',
				)}
			</div>
			{@render restOptions('short')}
			{#each combat.rests.slotRecoveryGroups as group (group.id)}
				<div class="popup-heading eyebrow">
					{localizedName(group.row, app.activeLocale)}
					· {$_('combat.menu.slotRecoveryBudget', { values: { budget: group.budget } })}
				</div>
				{#each group.slots as slot (slot.level)}
					{@render hitDieRow({
						die: $_('combat.menu.slotRecoveryLevel', { values: { level: slot.level } }),
						count: $_('combat.menu.hitDiceSpent', { values: { count: slot.count } }),
						picked: combat.rests.slotRecoveries[group.id]?.[String(slot.level)] ?? 0,
						canMore: combat.rests.slotRecoveryRoom(group.id, slot.level) > 0,
						step: (delta) => combat.rests.stepSlotRecovery(group.id, slot.level, delta),
						slot: true,
					})}
				{/each}
			{/each}
			{#if combat.shortRestMode === 'dice' && combat.hitDice.length}
				{#each combat.hitDice as h (h.die)}
					{@render hitDieRow({
						die: h.die,
						count: `${h.left}/${h.max}`,
						picked: combat.hdPick[h.die] ?? 0,
						canMore: (combat.hdPick[h.die] ?? 0) < h.left,
						step: (delta) => combat.hdPickInc(h.die, delta),
					})}
				{/each}
				{#if combat.hdPickCount > 0 && combat.rests.shortRestHealing.length}
					<label class="field rest-choice">
						<span>{$_('combat.menu.restHealing')}</span>
						<select bind:value={combat.rests.shortRestHealingPick}>
							<option value="">{$_('combat.menu.restHealingNone')}</option>
							{#each combat.rests.shortRestHealing as { row } (row.effectiveId)}
								<option value={row.id}>{localizedName(row, app.activeLocale)}</option>
							{/each}
						</select>
					</label>
				{/if}
				<p class="note" style="padding: 4px 13px">
					<!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitizeHtml on the same value -->
					{@html sanitizeHtml($_('combat.menu.hitDiceNote'))}
				</p>
				<div class="field" style="padding: 0 13px 4px">
					<button class="submit-btn" onclick={() => combat.commitShortRest()}>
						{combat.hdPickCount
							? $_('combat.menu.takeShortRestSpend', { values: { count: combat.hdPickCount } })
							: $_('combat.menu.takeShortRest')}
					</button>
				</div>
			{:else}
				{#if combat.shortRestMode === 'dice'}
					<p class="note" style="padding: 8px 13px">{$_('combat.menu.noHitDiceNote')}</p>
				{/if}
				<div class="field" style="padding: 0 13px 4px">
					<button class="submit-btn" onclick={() => combat.commitShortRest()}>
						{$_('combat.menu.takeShortRest')}
					</button>
				</div>
			{/if}
		{:else if overlay.kind === 'restlong'}
			{@const rests = combat.rests}
			<div class="popup-heading eyebrow" style="border: 0">
				{$_(rests.longRestAsksWhich ? 'combat.menu.longRestTitle' : 'combat.restKind.long')}
			</div>
			{@render restOptions('long')}
			{#if rests.cantripChoice}
				<label class="field rest-choice">
					<span>{$_('combat.menu.lineageCantrip')}</span>
					<select bind:value={rests.longRestCantrip}>
						{#each rests.cantripChoice.spells as spell (spell.effectiveId)}
							<option value={spell.effectiveId}>{localizedName(spell, app.activeLocale)}</option>
						{/each}
					</select>
				</label>
			{/if}
			{#if rests.longRestAsksWhich}
				{#each rests.hitDice.filter((h) => h.spent > 0) as h (h.die)}
					{@render hitDieRow({
						die: h.die,
						count: $_('combat.menu.hitDiceSpent', { values: { count: h.spent } }),
						picked: rests.hdRecover[h.die] ?? 0,
						canMore:
							(rests.hdRecover[h.die] ?? 0) < h.spent &&
							rests.hdRecoverCount < rests.hdRecoverBudget,
						step: (delta) => rests.hdRecoverInc(h.die, delta),
					})}
				{/each}
				<p class="note" style="padding: 4px 13px">
					{$_('combat.menu.longRestNote', {
						values: { count: rests.hdRecoverCount, budget: rests.hdRecoverBudget },
					})}
				</p>
			{/if}
			<div class="field" style="padding: 0 13px 4px">
				<button class="submit-btn" onclick={rests.commitLongRest}>
					{$_('combat.menu.takeLongRest')}
				</button>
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
	.popup-heading {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: var(--font-size-micro);
		padding: var(--space-2-5) var(--space-3);
		border-bottom: var(--border-thin) solid var(--color-border);
	}
	.row-why {
		margin: 0;
		padding: var(--space-1-5) var(--space-3);
		white-space: pre-line;
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.row-swing {
		display: flex;
		gap: var(--space-1-5);
		padding: var(--space-1-5) var(--space-3);
	}
	.menu-row.is-gone {
		color: var(--color-danger);
	}
	/* a shortcut beside the act it stands for, at the row's far end */
	.menu-shortcut {
		margin-inline-start: auto;
		padding: 0 var(--space-1);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-sm);
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
	}
	.menu-row {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		width: 100%;
		padding: var(--space-2) var(--space-2-5);
		border: 0;
		background: transparent;
		border-radius: var(--radius);
		cursor: pointer;
		color: var(--color-text);
		text-align: start;
		font: inherit;
	}
	.menu-row:hover,
	.menu-row.is-active {
		background: var(--color-surface-2);
	}
	/* a row the picker does not own states a fact; it is not a control, so it does not offer one */
	.menu-row.is-blocked:hover {
		background: transparent;
	}
	.menu-row .main {
		flex: 1;
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--font-size-sm);
	}
	.menu-row .meta {
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
	}
	.menu-row .effect-icon {
		width: var(--size-4-5);
		text-align: center;
		color: var(--color-good);
	}
	/* the coin-weight switch sits in the same row shape the menu's buttons use, minus the button */
	.coin-weight {
		font-size: var(--font-size-sm);
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-1-5) var(--space-3);
	}
	/* visibility = open/closed eye (shared EyeIcon glyph in currentColor), teal when shown */
	.passive-eye {
		display: inline-grid;
		place-items: center;
		width: var(--size-5-5);
		height: var(--size-4);
		flex: none;
		color: var(--color-text-muted);
		opacity: 0.55;
	}
	.passive-eye.on {
		color: var(--color-good);
		opacity: 1;
	}
	/* the presets, above the per-row eyes they write */
	.view-presets {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1-5);
		padding: var(--space-1) var(--space-3) var(--space-2);
	}
	/* --- section label + search + divider (d-menus) --- */
	.section {
		font-size: var(--font-size-micro);
		padding: var(--space-2) var(--space-3) var(--space-1);
	}
	.divider-light {
		height: 1px;
		background: var(--color-border);
		margin: var(--space-1) 0;
	}
	/* duration picker (add-effect + custom-effect) — buttons reuse global .pill-btn; only the row
	   layout, the value text, and the ∞-active tint are picker-specific */
	.dur-picker {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-1) var(--space-3) var(--space-2);
	}
	.search {
		display: flex;
		align-items: center;
		gap: var(--space-2-5);
		padding: var(--space-3) var(--space-3);
		border-bottom: var(--border-thin) solid var(--color-border);
		font-size: var(--font-size-body);
	}
	.search input {
		all: unset;
		flex: 1;
		color: var(--color-text);
	}
	.search .search-icon {
		color: var(--color-text-muted);
	}
	/* --- temp HP / custom modifier panel --- */
	.menu-panel {
		padding: var(--space-3) var(--space-3);
	}
	.field {
		display: flex;
		gap: var(--space-2);
		margin: var(--space-1-5) 0 var(--space-2);
	}
	.rest-choice {
		align-items: center;
		padding-inline: var(--space-3);
	}
	/* menu text inputs: the roll-builder field and the custom-modifier target share one style */
	.field input,
	.rest-choice select,
	.modifier-target {
		flex: 1;
		min-width: 0;
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius);
		color: var(--color-text);
		font: inherit;
		padding: var(--space-2) var(--space-2-5);
	}
	.submit-btn {
		font-family: var(--font-display);
		font-weight: 700;
		background: var(--color-good-soft);
		border: var(--border-thin) solid var(--color-good);
		color: var(--color-good);
		border-radius: var(--radius);
		padding: var(--space-2) var(--space-3-5);
		cursor: pointer;
	}
	.note {
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
		margin: 0;
	}
	/* `:global` because the two notes carrying a <b> arrive through `{@html}` — a translated sentence
	   keeps its emphasis inside the string, where a translator can move it, and scoped styles do not
	   reach markup Svelte never compiled. */
	.note :global(b) {
		color: var(--color-resource);
	}
	.modifier-row {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.modifier-sign {
		width: var(--size-9);
		font-family: var(--font-mono);
		font-size: var(--font-size-md);
		font-weight: 700;
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius);
		color: var(--color-text);
		cursor: pointer;
	}
	.modifier-amount {
		width: 58px;
		text-align: center;
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius);
		color: var(--color-text);
		font: inherit;
		padding: var(--space-2) var(--space-1-5);
	}
	/* --- short-rest Hit-Dice picker --- */
	.hitdice-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		padding: var(--space-1) var(--space-3);
	}
	.hitdice-name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-sm);
	}
	.hitdice-name small {
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
		margin-inline-start: var(--space-1);
	}
	.hitdice-steppers {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.hitdice-pick {
		min-width: var(--size-4-5);
		text-align: center;
		font-family: var(--font-mono);
		font-size: var(--font-size-sm);
		color: var(--color-good);
	}
	/* --- pin skills (two-column) --- */
	.pin-wrap {
		column-count: 2;
		column-gap: var(--space-3-5);
		column-rule: var(--border-thin) solid var(--color-border);
		padding: var(--space-1-5);
	}
	.pin-wrap .category-block {
		break-inside: avoid;
	}
	.pin-wrap .section {
		padding: var(--space-1-5) var(--space-1-5) var(--space-0-5);
	}
	.pin-wrap .menu-row .skill-name {
		font-size: var(--font-size-sm);
	}
</style>
