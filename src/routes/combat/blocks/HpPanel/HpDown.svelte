<script lang="ts">
	// The hit-point block at 0 hit points: an emergency that looks like one. Rescue pulls from one
	// edge and death from the other, each ground a third further per save; a save is a glyph the
	// player may also press; and the third of either ends it on one face — `Stabilized` on rescue's
	// own ground, `Dead` on a block gone black — whatever motion led there.
	//
	// There is no amount and no minus here: a hit taken while down is a failure the player presses,
	// two for a critical. The healing control stays as the way back up.
	import { untrack, type Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import DiceIcon from '#lib/components/DiceIcon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { DEATH_CAUSE_LABEL } from '#lib/combat/helpers.ts';
	import type { Character, DownMotion } from '#lib/character/schema.ts';
	import { DEATH_SAVE_DC, DEATH_SAVE_TRACK, isStable } from '#lib/play/hit-points.ts';
	import { combat } from '../../combat-view-model.svelte';
	import DownSide from './DownSide.svelte';
	import { SKULL_GLYPH, WINGS_GLYPH } from './save-glyphs';
	import type { DownShown } from './down-motions';

	let {
		c,
		motion,
		shown = null,
		played,
		pencil,
		fingered = false,
	}: {
		c: Character;
		motion: DownMotion;
		/** A face to DRAW instead of the character's own (`DownShown`). It is looked at, never pressed. */
		shown?: DownShown | null;
		/** Was the ending watched? Then the winning ground is seen to cross the block first. */
		played: boolean;
		pencil: Snippet;
		/** The narrow head's block: the heal and the revival stand under it at a finger's size, and
		 *  every target inside it is as large as the ground it is drawn on (the phone's Z3). */
		fingered?: boolean;
	} = $props();

	const { openMenu } = combat;
	const PIPS = Array.from({ length: DEATH_SAVE_TRACK }, (_unused, index) => index);
	/** How long the winning ground takes to cross the block, the verdict to stand on it — and the
	 *  motion under a dead block to be let go. The stylesheet's `--cross` is the first of the three. */
	const VERDICT_SETTLES_MS = 1900;

	const saves = $derived(shown ?? c.play.deathSaves);
	const dead = $derived(shown ? shown.ending === 'dead' : !!c.play.death);
	const stable = $derived(shown ? shown.ending === 'stable' : isStable(c.play));
	const cause = $derived(shown ? shown.cause : (c.play.death?.cause ?? null));
	const over = $derived(dead ? 'dead' : stable ? 'stable' : null);
	/**
	 * The ending is drawn in two steps: first the face as it stood, then the winning ground at its
	 * full width — so a death the track did not cause (massive damage, exhaustion) is SEEN to cross
	 * the block from death's edge, as the third failure's does, and the verdict waits for it. A face
	 * that opens on an ending nobody watched starts covered.
	 */
	// an ending nobody watched is covered from its FIRST frame: set a frame late, the winning ground
	// would be seen to stand a third short and close the gap
	let covered = $state(untrack(() => !!over && !played));
	$effect(() => {
		if (!over) {
			covered = false;
			return;
		}
		if (!played || covered) {
			covered = true;
			return;
		}
		// two frames: the first paints the ground where it stood, the second lets it travel
		let frame = requestAnimationFrame(
			() => (frame = requestAnimationFrame(() => (covered = true))),
		);
		return () => cancelAnimationFrame(frame);
	});
	const earned = $derived({
		good: stable && covered ? DEATH_SAVE_TRACK : dead ? 0 : Math.min(saves.successes, 2),
		// the side that lost gives its ground up, so the verdict stands on one colour
		bad: dead && covered ? DEATH_SAVE_TRACK : stable && covered ? 0 : Math.min(saves.failures, 2),
	});
	/** Only the save that ended it can be taken back, and only when a save did. */
	const canTakeBack = $derived(stable || cause === 'death_saves');

	// Under the black nothing is seen, so nothing keeps moving there: the motion goes once the
	// verdict stands. A character already dead when the sheet opens starts that way.
	let settled = $state(untrack(() => dead && !played));
	$effect(() => {
		if (!dead) {
			settled = false;
			return;
		}
		const timer = setTimeout(() => (settled = true), VERDICT_SETTLES_MS);
		return () => clearTimeout(timer);
	});
	/** The number the save came up as stands on the press that threw it. A motion being chosen on a
	 *  character who is up (no hit points of its own to say) has no roll behind it. */
	const thrown = $derived(shown?.hitPoints === null ? null : combat.hp.lastDeathSave);
	const playing = $derived(settled ? 'none' : motion);
</script>

{#snippet glyph(paths: readonly string[], size: number)}
	<svg
		class="hand-drawn"
		viewBox="0 0 24 24"
		width={size}
		height={size}
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		{#each paths as d (d)}<path {d} />{/each}
	</svg>
{/snippet}

{#snippet track(kind: 'successes' | 'failures')}
	{@const good = kind === 'successes'}
	<div
		class="saves"
		class:good
		class:bad={!good}
		role="group"
		aria-label={$_(good ? 'combat.hp.deathSuccesses' : 'combat.hp.deathFailures')}
	>
		{#each PIPS as index (index)}
			<button
				type="button"
				class="save"
				class:earned={saves[kind] > index}
				aria-pressed={saves[kind] > index}
				aria-label={$_(good ? 'combat.hp.successN' : 'combat.hp.failureN', {
					values: { n: index + 1 },
				})}
				onclick={() => combat.toggleDeathSave(kind, index)}
			>
				{@render glyph(good ? WINGS_GLYPH : SKULL_GLYPH, 28)}
			</button>
		{/each}
	</div>
{/snippet}

{#snippet face()}
	{#if thrown}
		{#key thrown}
			<b
				class="d20-face"
				class:good={thrown.total >= DEATH_SAVE_DC}
				class:bad={thrown.total < DEATH_SAVE_DC}
				class:nat-20={thrown.natural === 20}
				class:nat-1={thrown.natural === 1}
				aria-hidden="true"
			>
				{thrown.total}
			</b>
		{/key}
	{/if}
{/snippet}

{#snippet heal()}
	<button type="button" class="hp-heal" onclick={(event) => openMenu('restore', event)}>
		<Icon name="plus" size={13} /><span class="hp-heal-words">{$_('combat.hp.healOrTemp')}</span>
	</button>
{/snippet}

<!-- the hit before this one dropped the character to 0, and the player may say the two presses were
     the damage types of ONE attack: the failure this one recorded is not a second hit -->
{#snippet sameBlow()}
	{#if combat.hp.oneBlowPastZero !== null}
		<button
			type="button"
			class="same-blow"
			onclick={combat.hp.oneBlow}
			use:provenance={$_('combat.hp.oneBlowHint')}
		>
			{$_('combat.hp.oneBlow')}
		</button>
	{/if}
{/snippet}

<div
	class="hp-face down {over ?? ''}"
	class:over={!!over}
	class:entering={!shown && !over && motion !== 'none'}
	class:fingered
	inert={shown ? true : undefined}
>
	<span class="visually-hidden" role="status">
		{thrown ? $_('combat.hp.deathSaveRolled', { values: { total: thrown.total } }) : ''}
	</span>
	<div class="grounds">
		<DownSide tone="good" earned={earned.good} motion={playing} />
		<DownSide tone="bad" earned={earned.bad} motion={playing} />
	</div>
	<div class="line" inert={over ? true : undefined}>
		{@render track('successes')}
		<div class="middle">
			<span class="eyebrow at">
				<span class="at-words">{$_('combat.hp.hitPoints')}</span>
				<span class="at-number">
					<b>{shown?.hitPoints ?? c.play.hp.current}</b> / {combat.hpMax}
				</span>{@render pencil()}
			</span>
			<div class="acts">
				<button
					type="button"
					class="roll"
					onclick={() => combat.deathSave()}
					use:provenance={$_('combat.hp.rollDeathSave')}
				>
					{#if thrown}{@render face()}{:else}<DiceIcon size={18} />{/if}<span class="roll-words">
						{$_('combat.hp.deathSave')}
					</span>
				</button>
				{#if !fingered}{@render heal()}{/if}
				{@render sameBlow()}
			</div>
		</div>
		{@render track('failures')}
	</div>
	{#if over && covered}
		<div class="verdict {over}" class:played role="status">
			<b>{$_(dead ? 'combat.hp.dead' : 'combat.hp.stable')}</b>
			{@render face()}
			{#if dead && cause}
				<small>{$_(DEATH_CAUSE_LABEL[cause])}</small>
				<!-- healing does not raise the dead; a revival does, and it is the player's to say -->
				{#if !fingered}<button type="button" class="revive" onclick={combat.revive}>
						{$_('combat.death.revived')}
					</button>{/if}
			{:else if !fingered}
				{@render heal()}
			{/if}
			{@render sameBlow()}
			{#if canTakeBack}
				<button
					type="button"
					class="take-back"
					onclick={combat.hp.takeBackLastSave}
					aria-label={$_('combat.hp.takeBackSave')}
					use:provenance={$_('combat.hp.takeBackSave')}
				>
					<Icon name="rotate-ccw" size={14} />
				</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.hp-face.down {
		position: relative;
		overflow: hidden;
		--side-share: 0.32;
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-accent);
		border-radius: var(--radius-lg);
		padding: var(--space-3) var(--space-4);
	}
	.hp-face.down.stable {
		border-color: var(--color-good);
	}
	.hp-face.down.dead {
		border-color: var(--color-border-strong);
		transition: border-color 0.7s 0.9s;
	}
	/* a right-to-left locale reads rescue from its own leading edge: the grounds turn over whole */
	.grounds {
		position: absolute;
		inset: 0;
	}
	:global([dir='rtl']) .grounds {
		transform: scaleX(-1);
	}
	.line {
		position: relative;
		display: grid;
		grid-template-columns: 32% 36% 32%;
		align-items: center;
		height: 100%;
		transition: opacity 0.35s;
	}
	/* At 0 HP the line mounts with both grounds empty, so no save motion marks the change. */
	@starting-style {
		.entering .line {
			opacity: 0;
		}
	}
	.over .line {
		opacity: 0;
	}
	.saves {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		justify-items: center;
	}
	:global([dir='rtl']) .saves.bad {
		direction: ltr;
	}
	.saves.good {
		--tone: var(--color-good);
		--on: var(--color-bg);
		--idle: 0.62;
	}
	.saves.bad {
		--tone: var(--color-accent);
		--on: var(--color-accent-text);
		--idle: 0.5;
		/* death counts inward from its own edge: its first skull is the outermost */
		direction: rtl;
	}
	.save {
		display: inline-flex;
		padding: 0;
		border: 0;
		border-radius: var(--radius);
		background: none;
		cursor: pointer;
		color: var(--tone);
		opacity: var(--idle);
		transition:
			color 0.35s,
			opacity 0.35s,
			transform 0.35s cubic-bezier(0.3, 1.6, 0.5, 1);
	}
	.save.earned {
		color: var(--on);
		opacity: 1;
		transform: scale(1.08);
	}
	.save:hover {
		opacity: 1;
	}
	.middle {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-1);
	}
	.at {
		white-space: nowrap;
	}
	.acts {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-1);
	}
	.roll {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1-5);
		padding: var(--space-1-5) var(--space-2-5);
		border-radius: var(--radius);
		border: var(--border-thick) solid var(--color-text);
		background: var(--color-bg);
		color: var(--color-text);
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-sm);
		white-space: nowrap;
		cursor: pointer;
	}
	.roll > :global(svg) {
		margin-inline: calc(var(--space-1-5) / 2);
	}
	/* the face stands where the die did, in the die's own room, so the press never changes size */
	.roll .d20-face {
		margin-block: calc(-1 * var(--space-1-5));
		margin-inline: calc(-1 * var(--space-1-5)) 0;
		animation: face-lands 0.45s cubic-bezier(0.3, 1.6, 0.5, 1);
	}
	@keyframes face-lands {
		from {
			opacity: 0;
			transform: rotate(-120deg) scale(0.4);
		}
	}
	/* the dice glyph fills its small die with the ground it stands on, so the two do not cross */
	.roll :global(path:last-child) {
		fill: var(--color-bg);
	}
	.hp-heal {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-full);
		border: var(--border-thin) solid var(--color-good);
		background: var(--color-good-soft);
		color: var(--color-good);
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-xs);
		white-space: nowrap;
		cursor: pointer;
	}
	.roll:hover,
	.hp-heal:hover,
	.revive:hover,
	.same-blow:hover {
		filter: brightness(1.14);
	}

	/* ---- the third save: one face, whatever motion led to it ---- */
	.verdict {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--space-1-5);
	}
	/* it stands only once the winning ground has crossed the block */
	.verdict.played {
		animation: verdict-in 0.7s 0.9s both;
	}
	@keyframes verdict-in {
		from {
			opacity: 0;
		}
	}
	.verdict > b:first-child {
		font-family: var(--font-display);
		font-weight: 800;
		font-size: var(--font-size-xl);
		line-height: 1;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}
	/* the roll that ended it, in the corner across from the way to take it back */
	.verdict .d20-face {
		position: absolute;
		top: var(--space-2);
		inset-inline-start: var(--space-2);
	}
	/* on rescue's own ground its own colour would not be seen */
	.verdict.stable .d20-face {
		background: var(--color-bg);
		color: var(--color-good);
	}
	.verdict small {
		font-size: var(--font-size-xs);
		text-align: center;
		opacity: 0.7;
	}
	.verdict.stable {
		color: var(--color-bg);
	}
	.verdict.dead {
		background: var(--color-death);
		color: var(--color-death-text);
	}
	.revive,
	.same-blow {
		padding: var(--space-1) var(--space-2-5);
		border-radius: var(--radius);
		border: var(--border-thin) solid var(--color-border-strong);
		background: var(--color-surface);
		color: var(--color-text);
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-xs);
		cursor: pointer;
	}
	/* the narrow head's targets: each save fills its share of its ground, the arrow its corner */
	.fingered {
		padding: var(--space-2);
	}
	.fingered .saves {
		align-self: stretch;
		align-items: stretch;
		justify-items: stretch;
	}
	.fingered .save {
		justify-content: center;
		align-items: center;
		min-height: var(--size-touch);
	}
	.fingered .take-back {
		top: 0;
		inset-inline-end: 0;
		width: var(--size-touch);
		height: var(--size-touch);
		justify-content: center;
		align-items: center;
	}
	.take-back {
		position: absolute;
		top: var(--space-2);
		inset-inline-end: var(--space-2);
		display: inline-flex;
		padding: var(--space-1);
		border: 0;
		border-radius: var(--radius);
		background: none;
		color: inherit;
		opacity: 0.6;
		cursor: pointer;
	}
	.take-back:hover,
	.take-back:focus-visible {
		opacity: 1;
	}

	/* ---- a narrow block is two storeys: the six saves with the number between them, large enough to
	   tell apart, and the roll under them with its words ---- */
	@container hp-block (max-width: 26rem) {
		.hp-face.down {
			--side-share: 0.4;
		}
		.line {
			grid-template: 'good at bad' 1fr 'acts acts acts' auto / 40% 20% 40%;
			gap: var(--space-1) 0;
		}
		.middle {
			display: contents;
		}
		.saves {
			align-self: stretch;
			align-items: stretch;
			justify-items: stretch;
		}
		.saves.good {
			grid-area: good;
		}
		.saves.bad {
			grid-area: bad;
		}
		.save {
			justify-content: center;
			align-items: center;
		}
		.save :global(svg) {
			width: var(--size-5-5);
			height: var(--size-5-5);
			scale: 1.3;
		}
		.at {
			grid-area: at;
			display: flex;
			flex-direction: column;
			align-items: center;
			letter-spacing: 0;
		}
		.at-words {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
		.at-number b {
			font-family: var(--font-display);
			font-size: var(--font-size-lg);
			color: var(--color-text);
		}
		.acts {
			grid-area: acts;
			flex-direction: row;
			align-items: stretch;
			gap: var(--space-2);
		}
		.roll {
			flex: 1 1 0;
			min-width: 0;
			justify-content: center;
			min-height: var(--size-touch);
		}
		.roll-words {
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.acts .hp-heal {
			justify-content: center;
			min-width: var(--size-touch);
			min-height: var(--size-touch);
			padding: 0;
			border-radius: var(--radius);
		}
		.acts .hp-heal-words {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
		.verdict .hp-heal {
			min-height: var(--size-touch);
			padding-inline: var(--space-2-5);
		}
	}
</style>
