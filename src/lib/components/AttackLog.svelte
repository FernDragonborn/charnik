<script lang="ts">
	// An action's attacks as the roll log keeps them (`RollRow` in its `log` layout). One attack is
	// one line; several are a grid where a throw is a COLUMN, what hits over what it deals, so the
	// captions and the types are said once however many throws there are. Both numbers weigh the same:
	// the app does not know what landed, and neither half is the answer without the other.
	//
	// A press anywhere on a throw re-reads its attack roll, which keeps the target a finger's size; a
	// press on the name opens the dice.
	import type { Snippet } from 'svelte';
	import type { RollToastAttack, RollToastDamage, RollToastModel } from '#lib/dice/roll-toast.ts';
	import { ADVANTAGE_CUE, ADVANTAGE_MODE } from '#lib/rules/dice.ts';
	import { damageTypeLabel } from '#lib/combat/attacks.ts';
	import { playFromStart } from '#lib/actions/playFromStart.ts';
	import { pointerHint } from '#lib/actions/provenance.ts';
	import { _ } from '#lib/i18n/index.ts';
	import DamageIcon from './DamageIcon.svelte';

	let {
		model,
		label,
		open,
		ontoggle,
		onAdvantage,
		canAmend,
		critical,
		hint,
		hitDice,
		damagePart,
	}: {
		model: RollToastModel;
		label: string;
		/** Are the dice in sight? The log holds it: it knows which roll a row is after the next one lands. */
		open: boolean;
		ontoggle?: (() => void) | undefined;
		onAdvantage?: ((attack: number) => void) | undefined;
		canAmend: (attack: RollToastAttack) => boolean;
		critical: (attack: RollToastAttack) => boolean;
		hint: (attack: RollToastAttack) => string;
		hitDice: Snippet<[RollToastAttack, number]>;
		damagePart: Snippet<[RollToastDamage, number, number]>;
	} = $props();

	/** As many columns as a phone's log holds; the throws after them start a second band. */
	const THROWS_PER_BAND = 5;
	const diceId = $props.id();
	const several = $derived(model.attacks.length > 1);
	const bands = $derived(
		Array.from({ length: Math.ceil(model.attacks.length / THROWS_PER_BAND) }, (_band, band) =>
			model.attacks.slice(band * THROWS_PER_BAND, (band + 1) * THROWS_PER_BAND),
		),
	);
	/** A volley says its provenance once: every throw of one cast carries the same upcast. */
	const said = $derived([...new Set(model.attacks.flatMap((attack) => attack.said ?? []))]);

	const missed = (attack: RollToastAttack) => attack.natural === 1;
	const damageSaid = (attack: RollToastAttack) =>
		missed(attack) ? $_('roller.miss') : String(attack.damageTotal);
	const throwLabel = (attack: RollToastAttack, index: number): string =>
		[
			several ? $_('roller.attackNumber', { values: { number: index + 1 } }) : label,
			...(model.tested ? [`${$_('roller.toHit')} ${attack.subtotal}`] : []),
			`${$_('roller.damage')} ${damageSaid(attack)}`,
		].join(', ');
</script>

{#snippet hitNumber(attack: RollToastAttack)}
	<b class="throw-number">
		{attack.subtotal}{#if attack.advantageMode && attack.advantageMode !== ADVANTAGE_MODE.neither}<span
				class="read-as {attack.advantageMode} advantage-cue advantage-cue-{ADVANTAGE_CUE[
					attack.advantageMode
				]}"
			></span>{/if}
	</b>
{/snippet}

{#snippet damageNumber(attack: RollToastAttack)}
	<b class="throw-number" class:miss-word={missed(attack)}>{damageSaid(attack)}</b>
{/snippet}

{#snippet oneThrow(attack: RollToastAttack, index: number)}
	{@const amend = canAmend(attack)}
	<svelte:element
		this={amend ? 'button' : 'span'}
		role={amend ? 'button' : undefined}
		type={amend ? 'button' : undefined}
		class="throw"
		class:tappable={amend}
		class:nat-20={critical(attack)}
		class:nat-1={missed(attack)}
		aria-label={amend ? throwLabel(attack, index) : undefined}
		use:pointerHint={hint(attack)}
		onclick={amend ? () => onAdvantage?.(index) : undefined}
	>
		{#if several}
			{#if model.tested}{@render hitNumber(attack)}{/if}
			{@render damageNumber(attack)}
		{:else}
			<span class="throw-half">
				<span class="eyebrow">{$_('roller.toHit')}</span>{@render hitNumber(attack)}
			</span>
			<span class="throw-half">
				<span class="eyebrow">{$_('roller.damage')}</span>{@render damageNumber(attack)}
			</span>
		{/if}
	</svelte:element>
{/snippet}

<div class="attack-log" class:several>
	<div class="attack-head">
		<button
			type="button"
			class="attack-name"
			aria-expanded={open}
			aria-controls={open ? diceId : undefined}
			onclick={() => ontoggle?.()}
		>
			<span class="attack-label">{label}</span>{#if several}<span class="attack-count">
					×{model.attacks.length}
				</span>{/if}
		</button>
		{#if several}
			<span class="attack-total">
				<span class="eyebrow">{$_('roller.total')}</span><b class="throw-number">
					{model.total}
				</b>{#each model.byType as part, i (i)}<span
						class="type-sum"
						use:pointerHint={damageTypeLabel(part.type, $_) || undefined}
					>
						{#if model.byType.length > 1}{part.total}{/if}<DamageIcon type={part.type} size={14} />
					</span>{/each}
			</span>
		{:else}{#each model.attacks as attack, i (i)}{@render oneThrow(attack, i)}{/each}{/if}
	</div>
	{#if several}
		{#each bands as band, b (b)}
			<div class="band">
				<span class="band-captions">
					{#if model.tested}<span class="eyebrow">{$_('roller.toHit')}</span>{/if}<span
						class="eyebrow"
					>
						{$_('roller.damage')}
					</span>
				</span>
				{#each band as attack, i (i)}{@render oneThrow(attack, b * THROWS_PER_BAND + i)}{/each}
			</div>
		{/each}
	{/if}
	{#if open}
		<div class="attack-dice" id={diceId} use:playFromStart>
			{#each model.attacks as attack, i (i)}
				<div class="throw-dice">
					{#if several}<span class="throw-index">{i + 1}</span>{/if}
					{#if model.tested}{@render hitDice(attack, i)}{/if}
					{#if missed(attack)}<span class="miss-word nat-1">
							{$_('roller.miss')}
						</span>{:else}{#each attack.damage as part, j (j)}{@render damagePart(
								part,
								i,
								j,
							)}{/each}{/if}
					{#if attack.amended}<span class="throw-note">{attack.amended}</span>{/if}
				</div>
			{/each}
		</div>
	{/if}
	{#each said as words (words)}<p class="throw-note">{words}</p>{/each}
</div>

<style>
	.attack-log {
		padding: var(--space-1-5) var(--space-2);
	}
	.attack-head {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	button {
		font: inherit;
		color: inherit;
		background: transparent;
		border: 0;
		padding: 0;
		cursor: pointer;
	}
	.attack-name {
		flex: 1;
		min-width: 0;
		display: flex;
		gap: var(--space-1-5);
		min-height: var(--size-8);
		align-items: center;
		text-align: start;
		border-radius: var(--radius-sm);
	}
	.attack-label {
		font-family: var(--font-display);
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.attack-name:hover .attack-label {
		text-decoration: underline;
		text-decoration-color: var(--color-border-strong);
		text-underline-offset: var(--space-1);
	}
	.attack-count {
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.attack-total {
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
	}
	.attack-total .throw-number {
		font-size: var(--font-size-lg);
	}
	.type-sum {
		display: inline-flex;
		align-items: center;
		gap: var(--space-0-5);
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.throw-number {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		font-family: var(--font-display);
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.throw {
		border-radius: var(--radius-sm);
	}
	.throw.tappable:hover {
		background: color-mix(in srgb, var(--color-text) 10%, transparent);
	}
	button:focus-visible {
		outline: var(--border-thick) solid var(--color-accent);
		outline-offset: calc(-1 * var(--border-thin));
	}
	.nat-20 {
		color: var(--color-resource);
	}
	.nat-1 {
		color: var(--color-danger);
	}
	.miss-word {
		font-size: var(--font-size-sm);
		font-weight: 600;
	}
	.read-as {
		flex: none;
	}
	.read-as.advantage {
		background: var(--color-good);
	}
	.read-as.disadvantage {
		background: var(--color-danger);
	}

	/* ---- one attack: a line, its two halves on the same places in every row ---- */
	.attack-head > .throw {
		display: flex;
		gap: var(--space-1);
		min-height: var(--size-8);
		padding-inline: var(--space-1);
	}
	/* a half is as wide in every row, and its caption and number stand together at its end: the
	   line's last figure meets the row's edge as every other roll's result does */
	.throw-half {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		justify-items: end;
		min-width: 7.5rem;
		align-items: center;
		gap: var(--space-1-5);
	}
	.throw-half .throw-number:not(.miss-word) {
		font-size: var(--font-size-lg);
	}

	/* ---- several: a column per throw, the captions standing once at the side ---- */
	.band {
		display: grid;
		grid-template-columns: auto repeat(5, minmax(0, 4.2rem));
	}
	.band + .band {
		margin-top: var(--space-1);
	}
	.band-captions,
	.band > .throw {
		display: grid;
		grid-auto-rows: 1.7rem;
		align-items: center;
	}
	.band-captions {
		padding-inline-end: var(--space-2-5);
	}
	.band > .throw {
		justify-items: center;
		border-inline-start: var(--border-thin) solid var(--color-border);
		border-start-start-radius: 0;
		border-end-start-radius: 0;
	}

	/* opening slides the rows under it (ui.md ▸ A change of height never jumps) */
	.attack-dice {
		display: grid;
		gap: var(--space-0-5);
		margin-top: var(--space-1);
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius);
		background: var(--color-surface-2);
		overflow: clip;
		animation: dice-open 160ms ease-out;
	}
	@keyframes dice-open {
		from {
			max-height: 0;
			opacity: 0;
		}
		to {
			max-height: 20rem;
		}
	}
	.throw-dice {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		column-gap: var(--space-2);
	}
	.throw-index {
		min-width: var(--space-3);
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.throw-note {
		margin: 0;
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.throw-dice > .throw-note {
		flex-basis: 100%;
	}
	@media (--finger) {
		.attack-name,
		.attack-head > .throw {
			min-height: var(--size-touch);
		}
	}
</style>
