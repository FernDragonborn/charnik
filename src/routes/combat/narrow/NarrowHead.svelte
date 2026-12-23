<script lang="ts">
	import { focusBack } from '#lib/stores/input-modality.svelte.ts';
	import { rescueFocus } from '#lib/actions/rescueFocus.ts';
	import { toolbarKeys } from '#lib/actions/toolbarKeys.ts';
	import { CLIP_COUNTED, countClipped } from '#lib/actions/countClipped.ts';
	// The character in one block, for a desktop window dragged small (`internals/ui.md` ▸ A narrow window,
	// `design-preview/narrow-desktop-variants.html`): who, how hurt, the three numbers
	// and what is on them. Each opens what stood around it on the wide screen — the name its title line
	// (D11), the hit points the damage, healing and exhaustion (D5), the armour class what it is made of
	// and the defenses (D10) — so the block stays one block.
	import { provenance } from '#lib/actions/provenance.ts';
	import type { Character } from '#lib/character/schema.ts';
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { signed, why } from '#lib/combat/helpers.ts';
	import { contributionText } from '#lib/combat/effects-view.ts';
	import { shownTrace } from '#lib/combat/shown-trace.ts';
	import { metres } from '#lib/util/format.ts';
	import { _ } from '#lib/i18n/index.ts';
	import DefenseStrip from '#lib/components/DefenseStrip.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { combat } from '../combat-view-model.svelte';
	import HpPanel from '../blocks/HpPanel/HpPanel.svelte';
	import HeadPopover from './HeadPopover.svelte';
	import CharacterFacts from './CharacterFacts.svelte';
	import HeadExits from './HeadExits.svelte';
	import HitLine from '../blocks/HpPanel/HitLine.svelte';
	import HpPad from '../blocks/HpPanel/HpPad.svelte';
	import { playLayout } from '../play-layout.svelte';
	import PanelCard from '../blocks/PanelCard.svelte';
	import PlayStrip from './PlayStrip.svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { THREE_COLUMNS_QUERY } from '#lib/config/narrow-window.ts';
	import { playFromStart } from '#lib/actions/playFromStart.ts';

	let {
		c,
		s,
		arrangeTab = '',
		phone = false,
		collapsed = false,
		slimHeight = $bindable(0),
		onexpand,
	}: {
		c: Character;
		s: CharacterSheet;
		arrangeTab?: string;
		/** The phone's head (PHONE-HEAD): three tight lines, and the rests behind a button. */
		phone?: boolean;
		/** The phone's tab has scrolled the head up to its one line, which now takes the presses. */
		collapsed?: boolean;
		/** The one line's height: what of the head stays in sight as the tab scrolls. */
		slimHeight?: number;
		/** A press on the one line's name: the whole head again. */
		onexpand?: () => void;
	} = $props();
	const arranging = $derived(combat.layout.arranging);

	const OPEN = {
		title: 'title',
		hp: 'hp',
		ac: 'ac',
		effects: 'effects',
		exhaustion: 'exhaustion',
		rests: 'rests',
	} as const;
	type Open = (typeof OPEN)[keyof typeof OPEN];
	let open = $state<{ what: Open; anchor: HTMLElement } | null>(null);
	const toggle = (what: Open, e: MouseEvent) => {
		const anchor = e.currentTarget;
		if (!(anchor instanceof HTMLElement)) return;
		open = open?.what === what ? null : { what, anchor };
	};
	const close = () => (open = null);
	/** How many effect chips the phone's one-line row cannot show (P27). */
	let clippedEffects = $state(0);
	// the hit points' popover hangs from a block that is not there at 0 hit points, where the head
	// itself is the block (Z3)
	$effect(() => {
		if (down && open?.what === OPEN.hp) close();
	});
	function healFromHead(): void {
		const anchor = open?.anchor;
		close();
		if (anchor) combat.openMenuAt('restore', anchor);
	}

	const hp = $derived(c.play.hp);
	/** At 0 hit points, or dead: the hit-point popover is the whole block with its saves. */
	const down = $derived(hp.current <= 0 || !!c.play.death);
	const exhaustionMax = $derived(combat.effects.exhaustionMax);
	const roomForTheField = new MediaQuery(THREE_COLUMNS_QUERY);
	const max = $derived(s.maxHp.value);
	const ofMax = (n: number) => `${Math.max(0, Math.min(100, (n / Math.max(1, max)) * 100))}%`;
</script>

{#snippet exhaustionStepper()}
	<div class="hp-exhaustion">
		<span>{$_('combat.exhaustion.title')} <b>{c.play.exhaustion}</b> / {exhaustionMax}</span>
		<button
			class="icon-button"
			aria-label={$_('combat.exhaustion.decrease')}
			disabled={c.play.exhaustion <= 0}
			onclick={() => combat.effects.setExhaustion(c.play.exhaustion - 1)}
		>
			<Icon name="minus" size={13} />
		</button>
		<button
			class="icon-button"
			aria-label={$_('combat.exhaustion.increase')}
			disabled={c.play.exhaustion >= exhaustionMax}
			onclick={() => combat.effects.setExhaustion(c.play.exhaustion + 1)}
		>
			<Icon name="plus" size={13} />
		</button>
	</div>
{/snippet}

<section class="narrow-head" class:phone data-region>
	<div class="headline" role="toolbar" aria-label={c.build.name} use:toolbarKeys>
		<div class="narrow-title" class:arranging>
			{#if arranging}
				<b class="who-name">
					{arrangeTab
						? $_('combat.arrange.currentTab', { values: { tab: arrangeTab } })
						: $_('combat.arrange.arranging')}
				</b>
			{:else}
				<button
					class="who"
					class:open={open?.what === OPEN.title}
					aria-expanded={open?.what === OPEN.title}
					onclick={(e) => toggle(OPEN.title, e)}
				>
					<span class="who-classes">{combat.className}</span>
					<b class="who-name">{c.build.name}<Icon name="chevron-down" size={13} /></b>
				</button>
			{/if}
			{#if phone && !arranging && !c.play.inCombat}
				<!-- the rests and the passing of time are pressed a few times a session, so on the phone
				     they wait behind one button; in a fight the strip is the turn and stands under the head -->
				<button
					type="button"
					class="pill-btn head-rests"
					aria-label={$_('combat.narrow.rests')}
					aria-expanded={open?.what === OPEN.rests}
					use:provenance={$_('combat.narrow.rests')}
					onclick={(e) => toggle(OPEN.rests, e)}
				>
					<!-- a camp, not the moon: the moon beside the controls reads as the theme switch -->
					<Icon name="tent" size={16} />
				</button>
			{/if}
			<button
				type="button"
				class="pill-btn narrow-arrange-toggle"
				aria-label={$_(arranging ? 'combat.arrange.done' : 'combat.arrange.start')}
				onclick={combat.layout.toggleArranging}
			>
				{#if arranging}{$_('combat.arrange.done')}
				{:else}<Icon name="sliders-horizontal" size={16} />{/if}
			</button>
		</div>

		{#if down}
			<!-- Z3: at 0 hit points the head IS the wide block, smaller — its tension is the point — and
			     the way back stands under it at a finger's size: healing, or the revival healing is not -->
			<div class="down-block" use:playFromStart><HpPanel {c} {s} fingered /></div>
			{#if c.play.death}
				<button type="button" class="down-act" onclick={combat.revive}>
					{$_('combat.death.revived')}
				</button>
			{:else}
				<button
					type="button"
					class="down-act heal"
					onclick={(event) => combat.openMenu('restore', event)}
				>
					<Icon name="plus" size={14} />{$_('combat.hp.healOrTemp')}
				</button>
			{/if}
		{:else}
			<button
				class="hp"
				class:open={open?.what === OPEN.hp}
				aria-expanded={open?.what === OPEN.hp}
				aria-label={$_('combat.hp.hitPoints')}
				onclick={(e) => toggle(OPEN.hp, e)}
			>
				<span class="hp-num">
					{hp.current} <small>/ {max}</small>{#if hp.temp}<em>+{hp.temp}</em>{/if}
				</span>
				<span class="hp-bar" aria-hidden="true">
					<i style="width: {ofMax(hp.current)}"></i><u style="width: {ofMax(hp.temp)}"></u>
				</span>
			</button>
		{/if}

		{#if roomForTheField.current && !down}
			<!-- D6: at half the screen the hit has room to stand open in the block itself -->
			<div class="hp-inline">
				<HitLine />
				<button
					type="button"
					class="hp-heal"
					aria-label={$_('combat.hp.healOrTemp')}
					use:provenance={$_('combat.hp.healOrTemp')}
					onclick={(event) => combat.openMenu('restore', event)}
				>
					<Icon name="plus" size={13} />
				</button>
			</div>
		{/if}

		<div class="stats">
			<button
				class="stat"
				class:open={open?.what === OPEN.ac}
				aria-expanded={open?.what === OPEN.ac}
				use:provenance={why(s.ac, $_)}
				onclick={(e) => toggle(OPEN.ac, e)}
			>
				{#if phone}<Icon name="shield" size={13} />{/if}<b>{s.ac.value}</b><span
					class:visually-hidden={phone}
				>
					{$_('combat.narrow.ac')}
				</span>
			</button>
			<button
				class="stat"
				use:provenance={why(s.initiative, $_)}
				onclick={(e) =>
					combat.roll(
						{ text: 'Initiative', key: 'combat.roll.initiative' },
						s.initiative.value,
						e,
						'initiative',
					)}
			>
				<b>{signed(s.initiative.value)}</b><span class:visually-hidden={phone}>
					{$_('combat.narrow.initiative')}
				</span>
			</button>
			<span class="stat" use:provenance={why(s.speed, $_)}>
				<b>{s.speed.value} ft</b><span class:visually-hidden={phone}>
					{$_('combat.narrow.speed')}
				</span>
			</span>
		</div>
	</div>
	<!-- what is on the character, one chip each — concentration first, with its way out — and the way
	     in last, so the row never disappears (the mock's chips line) -->
	<div class="chips" role="toolbar" aria-label={$_('combat.panel.effects')} use:toolbarKeys>
		<div class="chips-scroll" use:countClipped={(count) => (clippedEffects = count)}>
			{#if combat.conc}
				{@const conc = combat.conc}
				{@const owed = combat.hp.owedConcentrationSaves.length > 0}
				<span class="chip conc" class:owed>
					<Icon name="target" size={11} />{owed
						? $_('combat.conc.saveOwed', { values: { spell: conc.label } })
						: conc.label}<button
						class="chip-x"
						onclick={(event) => {
							combat.endConcentrationByHand();
							rescueFocus(event);
						}}
						aria-label={$_('combat.hp.endConcentration', { values: { spell: conc.label } })}
						use:provenance={$_('combat.hp.endConcentration', { values: { spell: conc.label } })}
					>
						<Icon name="x" size={10} />
					</button>
				</span>
			{/if}
			{#if down && exhaustionMax > 0}
				<!-- at 0 hit points the head is the block and the hit points' popover is gone: exhaustion is
			     stepped from its own chip, which stands even at 0 so it can be raised -->
				<button
					type="button"
					class="chip"
					class:bad={c.play.exhaustion > 0}
					aria-expanded={open?.what === OPEN.exhaustion}
					onclick={(e) => toggle(OPEN.exhaustion, e)}
				>
					{$_('combat.exhaustion.reading', {
						values: { level: c.play.exhaustion, max: exhaustionMax },
					})}
				</button>
			{:else if c.play.exhaustion > 0}
				<span class="chip bad">
					{$_('combat.exhaustion.reading', {
						values: { level: c.play.exhaustion, max: exhaustionMax },
					})}
				</span>
			{/if}
			<!-- P27: every chip opens the whole list, what each effect does and how long it lasts, on any tab -->
			<!-- newest first: the line scrolls sideways, and what an act just put on must be in sight -->
			{#each c.play.effects.toReversed() as effect (effect.iid)}
				<button
					type="button"
					class="chip"
					class:good={effect.positive}
					class:bad={!effect.positive}
					{...{ [CLIP_COUNTED]: '' }}
					aria-expanded={open?.what === OPEN.effects}
					onclick={(e) => toggle(OPEN.effects, e)}
				>
					{effect.label}
				</button>
			{/each}
		</div>
		<!-- P27: what the line cannot show is counted at its end, and the count opens all of it -->
		<span class="chips-end">
			<!-- its room is kept while nothing is out of sight: a chip that came and went with the count
			     changed the row's length under the finger, and every pill jumped (PHONE-PILLS) -->
			{#if c.play.effects.length > 0}
				<button
					type="button"
					class="chip more"
					class:spent={clippedEffects === 0}
					aria-expanded={open?.what === OPEN.effects}
					aria-label={$_('combat.narrow.moreEffects', { values: { count: clippedEffects } })}
					onclick={(e) => toggle(OPEN.effects, e)}
				>
					+{clippedEffects}
					<Icon name="chevron-right" size={11} />
				</button>
			{/if}
			<button
				class="chip add"
				aria-label={$_('combat.narrow.addEffect')}
				use:provenance={$_('combat.narrow.addEffect')}
				onclick={(e) => combat.openMenu('addstate', e)}
			>
				<Icon name="plus" size={11} />
			</button>
		</span>
	</div>
	{#if phone && !arranging}
		<!-- the one line the head leaves in sight as the tab scrolls: it fades in over the head's foot
		     as the rows above scroll away under the finger, so nothing changes height and nothing
		     jumps — and it takes presses only once it is all that is left -->
		<div
			class="slim-line"
			inert={!collapsed}
			aria-hidden={!collapsed}
			bind:offsetHeight={slimHeight}
		>
			<button type="button" class="slim-who" onclick={() => onexpand?.()}>
				<b class="who-name">{c.build.name}</b>
			</button>
			{#if !down}
				<button
					type="button"
					class="slim-hp"
					aria-label={$_('combat.hp.hitPoints')}
					aria-expanded={open?.what === OPEN.hp}
					onclick={(e) => toggle(OPEN.hp, e)}
				>
					<span class="hp-num">
						{hp.current} <small>/ {max}</small>{#if hp.temp}<em>+{hp.temp}</em>{/if}
					</span>
				</button>
			{/if}
			<span class="stat" use:provenance={why(s.ac, $_)}>
				<Icon name="shield" size={13} /><b>{s.ac.value}</b>
			</span>
			{#if c.play.effects.length}
				<button
					type="button"
					class="stat effects-count"
					aria-expanded={open?.what === OPEN.effects}
					aria-label={$_('combat.narrow.effectsCount', {
						values: { count: c.play.effects.length },
					})}
					onclick={(e) => toggle(OPEN.effects, e)}
				>
					<Icon name="sparkles" size={13} /><b>{c.play.effects.length}</b>
				</button>
			{/if}
			<span class="slim-bar" aria-hidden="true">
				<i style="width: {ofMax(hp.current)}"></i><u style="width: {ofMax(hp.temp)}"></u>
			</span>
		</div>
	{/if}
</section>

{#if open?.what === OPEN.rests}
	<HeadPopover anchor={open.anchor} label={$_('combat.narrow.rests')} onclose={close}>
		<PlayStrip {c} phone />
	</HeadPopover>
{:else if open?.what === OPEN.title}
	<HeadPopover anchor={open.anchor} label={c.build.name} onclose={close}>
		{#if phone}<HeadExits onleave={close} />{/if}
		<CharacterFacts {c} {s} />
	</HeadPopover>
{:else if open?.what === OPEN.exhaustion}
	<HeadPopover anchor={open.anchor} label={$_('combat.exhaustion.title')} onclose={close}>
		{@render exhaustionStepper()}
	</HeadPopover>
{:else if open?.what === OPEN.hp}
	<HeadPopover anchor={open.anchor} label={$_('combat.hp.hitPoints')} onclose={close}>
		<!-- D5: the hit on one line — amount, type, the red press — healing and temporary hit points
			     behind the green one, and exhaustion as a stepper -->
		{#if playLayout.fingerScreen}
			<!-- P7: under a finger the hit points are the number pad, and Heal and Temp HP stand in it -->
			<HpPad
				ondone={() => {
					const back = open?.anchor;
					close();
					focusBack(back);
				}}
			/>
			{#if exhaustionMax > 0}{@render exhaustionStepper()}{/if}
		{:else}
			<div class="hp-quick">
				<HitLine />
				<!-- one popover at a time on a narrow screen: the hit points step aside for healing,
				     which opens under the same hit-point block -->
				<button type="button" class="hp-heal" onclick={healFromHead}>
					<Icon name="plus" size={13} />{$_('combat.hp.healOrTemp')}
				</button>
				{#if exhaustionMax > 0}{@render exhaustionStepper()}{/if}
			</div>
		{/if}
	</HeadPopover>
{:else if open?.what === OPEN.effects}
	<HeadPopover anchor={open.anchor} label={$_('combat.panel.effects')} onclose={close}>
		<div class="effects-pop"><PanelCard pid="effects" {c} {s} asTab /></div>
	</HeadPopover>
{:else if open?.what === OPEN.ac}
	<HeadPopover anchor={open.anchor} label={$_('combat.narrow.ac')} onclose={close}>
		<p class="ac-total">{$_('combat.section.armorClass')} <b>{s.ac.value}</b></p>
		<!-- the parts a reader adds up, as the wide screen's tile prints them -->
		<ul class="ac-parts">
			{#each shownTrace(s.ac) as part, index (index)}<li>{contributionText(part, $_)}</li>{/each}
		</ul>
		<DefenseStrip sheet={s} graph={combat.graph} system={c.system} showArmorClass={false} />
		<p class="ac-speed">
			{$_('combat.narrow.speed')}
			{$_('units.distance', { values: { feet: s.speed.value, metres: metres(s.speed.value) } })}
		</p>
	</HeadPopover>
{/if}

<style>
	.narrow-head {
		container-type: inline-size;
		flex: none;
		padding: var(--space-3) var(--space-3);
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-lg);
	}
	.headline {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	.narrow-title {
		display: flex;
		/* from the name's own width, not from nothing: the free space in the line goes to the name
		   before it is cut */
		flex: 1 1 auto;
		min-inline-size: 0;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-1);
	}
	/* at the line's end, and still at the end when a long "Arranging…" wraps it under the words */
	.narrow-arrange-toggle {
		flex: none;
		margin-inline-start: auto;
		min-block-size: calc(var(--space-5) + var(--space-2));
	}
	.narrow-title.arranging {
		flex-wrap: wrap;
	}
	.who,
	.hp,
	.stat {
		background: transparent;
		border: var(--border-thin) solid transparent;
		border-radius: var(--radius);
		color: var(--color-text);
		text-align: start;
		cursor: pointer;
	}
	.who {
		flex: 1;
		min-width: 0;
		padding: var(--space-1);
	}
	.who-classes {
		display: block;
		color: var(--color-accent-bright);
		font-size: var(--font-size-micro);
		letter-spacing: var(--tracking-label);
		text-transform: uppercase;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.who-name {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		font-family: var(--font-display);
		font-size: var(--font-size-md);
		/* a name is read whole: where the line has no room it takes a second one rather than an
		   ellipsis */
		text-wrap: balance;
		overflow-wrap: anywhere;
	}
	.hp {
		flex: none;
		width: 8rem;
		padding: var(--space-1) var(--space-2);
	}
	.open {
		border-color: var(--color-border-strong);
		background: var(--color-surface-2);
	}
	.hp-num {
		display: block;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-xl);
		white-space: nowrap;
	}
	.hp-num small {
		font-weight: 400;
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}
	.hp-num em {
		font-style: normal;
		font-size: var(--font-size-xs);
		color: var(--color-good);
		margin-inline-start: var(--space-1);
	}
	.hp-bar {
		display: flex;
		height: 5px;
		margin-top: var(--space-1-5);
		border-radius: var(--radius-full);
		background: var(--color-bg);
		overflow: hidden;
	}
	.hp-bar i {
		background: var(--color-accent);
	}
	.hp-bar u {
		background: var(--color-good);
	}
	.stats {
		display: flex;
		flex: none;
		gap: var(--space-1);
	}
	.stat {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: var(--space-1) var(--space-1-5);
	}
	.stat b {
		font-family: var(--font-display);
		font-size: var(--font-size-lg);
		white-space: nowrap;
	}
	.stat span {
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
		margin-top: var(--space-2);
	}
	/* only the phone's one line scrolls (`PhonePlay.svelte`); a row that wraps has the chips and its
	   end in one flow */
	.chips-scroll {
		display: contents;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		padding: 1px var(--space-2);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-full);
		background: transparent;
		color: var(--color-text-muted);
		font-size: var(--font-size-xs);
		white-space: nowrap;
	}
	button.chip {
		cursor: pointer;
	}
	.effects-pop {
		width: 24rem;
		max-width: 100%;
	}
	.chip.conc,
	.chip.bad {
		color: var(--color-accent-bright);
		border-color: var(--color-accent);
	}
	.chip.conc {
		background: var(--color-accent-soft);
	}
	/* what is at stake while a save is owed: the strip below asks for it */
	.chip.conc.owed {
		color: var(--color-warning);
		border-color: var(--color-warning);
		background: transparent;
	}
	.chip.good {
		color: var(--color-good);
		border-color: var(--color-good-line);
	}
	.chip.add {
		border-style: dashed;
		cursor: pointer;
	}
	.chip.more.spent {
		visibility: hidden;
	}
	/* the way in stands at the row's end, wherever the effects stop: with none it is not at the start,
	   and the room the zero count keeps falls between the pills and it, where no gap shows */
	.chips-end {
		display: inline-flex;
		gap: var(--space-1);
		margin-inline-start: auto;
	}
	.chip-x {
		display: inline-grid;
		place-items: center;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		cursor: pointer;
	}
	.hp-quick {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 15rem;
	}
	.hp-heal {
		align-self: flex-start;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-1);
		padding: var(--space-1-5) var(--space-2-5);
		border: var(--border-thin) solid var(--color-good);
		border-radius: var(--radius-full);
		background: var(--color-good-soft);
		color: var(--color-good);
		font-weight: 600;
		cursor: pointer;
	}
	.hp-inline {
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
		flex: 0 1 15rem;
		min-width: 0;
	}
	.hp-exhaustion {
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}
	.hp-exhaustion span {
		margin-inline-end: auto;
	}
	/* under a finger the small presses grow, not the words: the ✕ takes the chip's whole end and the
	   exhaustion steps are 44px */
	@media (--finger) {
		.chip-x {
			min-inline-size: 1.5rem;
			min-block-size: 1.5rem;
			margin-block: -1px;
			margin-inline-end: calc(-1 * var(--space-2));
		}
		.hp-exhaustion .icon-button {
			min-inline-size: 2.75rem;
			min-block-size: 2.75rem;
		}
	}
	/* the 0 hit point block lays its saves out by its own width, and a popover sized to its content
	   gives it none: it takes the popover's whole width, as P25b draws it */
	.ac-total {
		margin: 0 0 var(--space-1);
		font-size: var(--font-size-sm);
	}
	.ac-parts {
		margin: 0 0 var(--space-2);
		padding: 0;
		list-style: none;
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}
	.down-block {
		flex: 1 1 100%;
		min-width: 0;
		animation: down-arrives 160ms ease-out;
	}
	@keyframes down-arrives {
		from {
			opacity: 0;
			max-height: 0;
		}
		to {
			max-height: 12rem;
		}
	}
	.down-act {
		flex: 1 1 auto;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-1-5);
		min-height: var(--size-touch);
		padding: 0 var(--space-4);
		border-radius: var(--radius-full);
		border: var(--border-thin) solid var(--color-border-strong);
		background: var(--color-surface-2);
		color: var(--color-text);
		font: 600 var(--font-size-sm) var(--font-display);
		cursor: pointer;
	}
	.down-act.heal {
		border-color: var(--color-good);
		background: var(--color-good-soft);
		color: var(--color-good);
	}
	.ac-speed {
		margin: var(--space-2) 0 0;
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}
	/* PHONE-HEAD (design-preview/phone-head-variants.html): edge to edge, the class beside the name,
	   the hit points' bar beside their number and the three numbers without their captions */
	.narrow-head.phone {
		position: relative;
		padding: var(--space-1-5) var(--space-3);
		border-width: 0 0 var(--border-thin);
		border-radius: 0;
	}
	.phone .headline {
		gap: 0 var(--space-2);
	}
	.phone .who {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		padding-block: 0;
	}
	.phone .who-name {
		flex: none;
		max-width: 70%;
	}
	.phone .who-classes {
		order: 1;
		flex: 1 1 0;
		min-width: 0;
		letter-spacing: normal;
		text-transform: none;
		color: var(--color-text-muted);
	}
	.phone .narrow-arrange-toggle,
	.head-rests {
		min-block-size: var(--size-8);
		min-inline-size: var(--size-8);
		padding: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}
	/* a word, not an icon, while it closes the arranging */
	.phone .arranging .narrow-arrange-toggle {
		padding-inline: var(--space-3);
	}
	.phone .narrow-title {
		justify-content: flex-start;
	}
	.head-rests {
		margin-inline-start: auto;
	}
	.phone .hp {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding-block: 0;
	}
	.phone .hp-num {
		font-size: var(--font-size-lg);
	}
	.phone .hp-bar {
		flex: 1;
		margin-top: 0;
	}
	.phone .stat {
		flex-direction: row;
		align-items: center;
		gap: var(--space-1);
		padding: var(--space-1) var(--space-2);
		border-color: var(--color-border);
		border-radius: var(--radius-full);
	}
	.phone .stat b {
		font-size: var(--font-size-sm);
	}
	.phone .chips {
		margin-top: var(--space-1);
	}
	/* the one line, over the head's foot: as opaque as the tab has scrolled the head away
	   (`--head-collapse`, 0 to 1, set by the phone's play screen) */
	.slim-line {
		position: absolute;
		inset: auto 0 0;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-block-size: var(--size-touch);
		padding-inline: var(--space-3);
		background: var(--color-surface);
		opacity: var(--head-collapse, 0);
	}
	.slim-who {
		flex: 1 1 0;
		min-width: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: start;
		cursor: pointer;
	}
	.slim-who .who-name {
		display: block;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.slim-hp {
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
	.slim-line .hp-num {
		font-size: var(--font-size-md);
	}
	/* the bar is a rule along the line's foot */
	.slim-bar {
		position: absolute;
		inset: auto 0 0;
		display: flex;
		height: var(--border-thick);
		background: var(--color-bg);
	}
	.slim-bar i {
		background: var(--color-accent);
	}
	.slim-bar u {
		background: var(--color-good);
	}
	/* a phone (P1): the name takes its own line and the numbers share the one under it */
	.headline:has(> .down-block) {
		flex-wrap: wrap;
	}
	@container (max-width: 420px) {
		.headline {
			flex-wrap: wrap;
			row-gap: var(--space-1);
		}
		.narrow-title {
			flex-basis: 100%;
		}
		.hp {
			flex: 1;
		}
	}
</style>
