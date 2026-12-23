<script lang="ts">
	// An attack or an action read where it is done from, as a spell is (`SpellSheet`): what it does over
	// the play screen, and the doing at the foot.
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { focusBack } from '#lib/stores/input-modality.svelte.ts';
	import HeadPopover from '../../narrow/HeadPopover.svelte';
	import type { RowReading } from './row-reading.ts';

	let { reading, onclose }: { reading: RowReading; onclose: () => void } = $props();

	function act(event: MouseEvent): void {
		const { act: pressed, anchor } = reading;
		onclose();
		focusBack(anchor);
		pressed?.run(event);
	}
</script>

<HeadPopover anchor={reading.anchor} label={reading.title} {onclose} drawer>
	<div class="row-sheet">
		<h2>{reading.title}</h2>
		{#if reading.text}<p class="row-text">{reading.text}</p>{/if}
		{#if reading.compendium}
			<a class="row-article" href={reading.compendium}>
				<Icon name="book-open" size={13} />{$_('combat.rowMenu.compendium')}
			</a>
		{/if}
		{#if reading.refusal}<p class="row-refusal">{reading.refusal}</p>{/if}
		{#if reading.act}
			<button
				type="button"
				class="btn primary"
				aria-disabled={!!reading.refusal || undefined}
				onclick={act}
			>
				{reading.act.label}
			</button>
		{/if}
	</div>
</HeadPopover>

<style>
	.row-sheet {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		max-height: min(32rem, 70dvh);
	}
	h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: var(--font-size-lg);
	}
	/* only the words scroll: the name stays above them and the press below */
	.row-text {
		margin: 0;
		min-height: 0;
		overflow: auto;
		white-space: pre-line;
		font-size: var(--font-size-sm);
	}
	.row-article {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		font-size: var(--font-size-sm);
	}
	.row-refusal {
		margin: 0;
		color: var(--color-danger);
		font-size: var(--font-size-sm);
	}
	.btn {
		flex: none;
		min-height: var(--size-9);
	}
	@media (--finger) {
		.btn {
			min-height: var(--size-touch);
		}
	}
</style>
