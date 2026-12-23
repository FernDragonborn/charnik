<script lang="ts">
	// What happened to the hit points: first the act, then its number in the same place. At rest it is
	// one row of three presses; a press turns that row into the line the act needs — a hit's amount and
	// type (`HitLine`), or the amount alone, since a type beside a heal reads as a kind of heal — and
	// saying it turns the row back. The row is one height either way, so nothing under it moves.
	import { tick } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { takeFocus } from '#lib/actions/takeFocus.ts';
	import { focusBack } from '#lib/stores/input-modality.svelte.ts';
	import { combat } from '../../combat-view-model.svelte';
	import { playLayout } from '../../play-layout.svelte';
	import HeadPopover from '../../narrow/HeadPopover.svelte';
	import HitLine from './HitLine.svelte';
	import HpPad from './HpPad.svelte';
	import { HP_ACT, type HpAct } from './hp-act';

	// glyphs: a line shared with the rest of the head has room for the signs and not for the words
	let { glyphs = false }: { glyphs?: boolean } = $props();

	const ACTS = [
		{ act: HP_ACT.damage, icon: 'minus', label: 'combat.hp.damage' },
		{ act: HP_ACT.heal, icon: 'plus', label: 'combat.hp.heal' },
		{ act: HP_ACT.temp, icon: 'shield', label: 'combat.hp.tempHp' },
	] as const;

	const hp = combat.hp;
	let asked = $state<HpAct | null>(null);
	let row: HTMLElement | undefined = $state();
	const said = $derived(ACTS.find(({ act }) => act === asked));

	/** Back to the three presses, the keyboard on the one that was pressed. */
	async function close() {
		const act = asked;
		asked = null;
		await tick();
		// at 0 hit points the row is gone, and the hit has already sent the focus to the death save
		focusBack(row?.querySelector<HTMLElement>(`[data-act="${act}"]`) ?? null);
	}
	function restore() {
		if (asked === HP_ACT.temp) hp.setTempHp();
		else combat.heal();
		void close();
	}
	function onKey(event: KeyboardEvent) {
		if (event.code !== 'Escape' || !asked) return;
		event.preventDefault();
		event.stopPropagation();
		void close();
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (Escape is caught for the fields inside) -->
<div class="hp-acts" class:glyphs bind:this={row} onkeydown={onKey}>
	{#if !said || playLayout.fingerScreen}
		{#each ACTS as { act, icon, label } (act)}
			<button
				type="button"
				class="hp-act {act}"
				data-act={act}
				aria-label={$_(label)}
				aria-expanded={asked === act}
				use:provenance={glyphs ? $_(label) : ''}
				onclick={() => (asked = asked === act ? null : act)}
			>
				<Icon name={icon} size={14} />{#if !glyphs}<span class="hp-act-word">{$_(label)}</span>{/if}
			</button>
		{/each}
	{:else}
		<button
			type="button"
			class="hp-act-back"
			aria-label={$_('combat.hp.actBack')}
			onclick={() => void close()}
		>
			<Icon name="x" size={14} />
		</button>
		{#if said.act === HP_ACT.damage}
			<HitLine ondone={() => void close()} />
		{:else}
			<form
				class="hp-restore"
				onsubmit={(event) => {
					event.preventDefault();
					restore();
				}}
			>
				<input
					type="number"
					min="0"
					inputmode="numeric"
					use:takeFocus
					bind:value={hp.healAmount}
					aria-label={$_('combat.hp.hpAmount')}
				/>
				<button
					class="hp-act {said.act}"
					aria-label={$_(said.label)}
					use:provenance={said.act === HP_ACT.temp ? $_('combat.menu.tempHpNote') : ''}
				>
					<Icon name={said.icon} size={16} />
				</button>
			</form>
		{/if}
	{/if}
</div>
{#if said && playLayout.fingerScreen && row}
	<!-- under a finger the number is the pad's: a field would call up the keyboard over the sheet -->
	<HeadPopover anchor={row} label={$_(said.label)} onclose={() => void close()}>
		<HpPad act={said.act} ondone={() => void close()} />
	</HeadPopover>
{/if}

<style>
	.hp-acts {
		display: flex;
		align-items: stretch;
		gap: var(--space-1-5);
		min-width: 0;
	}
	.hp-act,
	.hp-act-back {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-1);
		min-height: var(--size-9);
		border-radius: var(--radius);
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-xs);
		cursor: pointer;
	}
	/* three equal shares, so a longer word in another language is cut and never moves its neighbour */
	.hp-act {
		flex: 1 1 0;
		min-width: var(--size-9);
		padding: 0 var(--space-1-5);
		border: var(--border-thin) solid var(--color-good);
		background: var(--color-good-soft);
		color: var(--color-good);
	}
	.hp-act.damage {
		border-color: var(--color-danger);
		background: var(--color-danger-soft);
		color: var(--color-danger);
	}
	/* temporary hit points are green and quieter, so they do not blur with healing */
	.hp-act.temp {
		border-color: var(--color-good-line);
		background: transparent;
	}
	.hp-act:hover {
		filter: brightness(1.14);
	}
	.hp-act-word {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.hp-act-back {
		flex: none;
		width: var(--size-7);
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--color-text-muted);
	}
	.hp-act-back:hover {
		color: var(--color-text);
	}
	.hp-acts > :global(.hit-line) {
		flex: 1;
	}
	.hp-restore {
		flex: 1;
		display: flex;
		gap: var(--space-1-5);
		min-width: 0;
	}
	.hp-restore input {
		flex: 1;
		min-width: 0;
		width: 4rem;
		padding: 0 var(--space-3);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius);
		background: var(--color-surface-2);
		color: var(--color-text);
		font-family: var(--font-mono);
		font-size: var(--font-size-md);
		appearance: textfield;
	}
	.hp-restore input::-webkit-inner-spin-button {
		appearance: none;
	}
	.hp-restore .hp-act {
		flex: none;
		min-width: 3rem;
	}
	.glyphs .hp-act {
		flex: none;
	}
	@media (--finger) {
		.hp-act,
		.hp-act-back {
			min-width: var(--size-touch);
			min-height: var(--size-touch);
		}
	}
	@container hp-block (max-width: 26rem) {
		.hp-act,
		.hp-act-back {
			min-height: var(--size-touch);
		}
	}
</style>
