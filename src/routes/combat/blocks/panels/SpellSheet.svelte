<script lang="ts">
	// A spell read where it is cast from: its facts and its text over the play screen, and the cast at
	// the foot, so the player who opened it to check does not go looking for the row again.
	import Icon from '#lib/components/Icon.svelte';
	import ArticleProse from '#lib/components/ArticleProse.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { buildDetail } from '#lib/content/detail.ts';
	import { overrides } from '#lib/content/overrides.svelte.ts';
	import { say, sayText } from '#lib/util/say.ts';
	import type { SpellRow } from '#lib/combat/spells.ts';
	import HeadPopover from '../../narrow/HeadPopover.svelte';
	import { combat } from '../../combat-view-model.svelte';

	let {
		spell,
		anchor,
		refusal,
		onclose,
		oncast,
	}: {
		spell: SpellRow;
		anchor: HTMLElement;
		/** Why it cannot be cast now; empty when it can. */
		refusal: string;
		onclose: () => void;
		oncast: (event: MouseEvent) => void;
	} = $props();

	const detail = $derived.by(() => {
		const row = combat.graph?.get(spell.ref);
		return row ? buildDetail(row, 'spell', { locale: app.activeLocale }) : null;
	});
	const body = $derived(
		(detail ? overrides.textFor(detail.rowId, app.activeLocale) : undefined) ??
			detail?.bodyHtml ??
			'',
	);
</script>

<HeadPopover {anchor} label={spell.name} {onclose} drawer>
	<div class="spell-sheet">
		<h2>{spell.name}</h2>
		{#if detail?.spell}
			<dl class="spell-facts">
				{#each detail.spell.cells as [name, value] (name.key)}
					<div>
						<dt class="eyebrow">{sayText(name, $_)}</dt>
						<dd>{say(value, $_)}</dd>
					</div>
				{/each}
			</dl>
			<div class="spell-text">
				<ArticleProse
					bodyMarkdown={body}
					higherLevel={detail.spell.higherLevel}
					material={detail.spell.material}
				/>
			</div>
		{/if}
		{#if refusal}<p class="spell-refusal">{refusal}</p>{/if}
		<button type="button" class="btn primary" aria-disabled={!!refusal} onclick={oncast}>
			<Icon name="sparkles" size={16} />{$_('combat.spells.castName', {
				values: { name: spell.name },
			})}
		</button>
	</div>
</HeadPopover>

<style>
	.spell-sheet {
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
	.spell-facts {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-1-5) var(--space-3);
		margin: 0;
		font-size: var(--font-size-sm);
	}
	.spell-facts dt {
		font-size: var(--font-size-micro);
	}
	.spell-facts dd {
		margin: 0;
	}
	/* only the words scroll: what a player came for stays above them, and the cast below */
	.spell-text {
		min-height: 0;
		overflow: auto;
		font-size: var(--font-size-sm);
	}
	.spell-refusal {
		margin: 0;
		color: var(--color-danger);
		font-size: var(--font-size-sm);
	}
	.btn {
		flex: none;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		min-height: var(--size-9);
	}
	@media (--finger) {
		.btn {
			min-height: var(--size-touch);
		}
	}
</style>
