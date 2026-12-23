<script lang="ts">
	// The hit-point block on its feet: the number and its bar, and what happened to it (`HpActs`). One height in every state — nothing appears INSIDE the block.
	import type { Snippet } from 'svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { whyHitPoints } from '#lib/combat/provenance-text.ts';
	import type { Character } from '#lib/character/schema.ts';
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { combat } from '../../combat-view-model.svelte';
	import HpActs from './HpActs.svelte';

	let { c, s, pencil }: { c: Character; s: CharacterSheet; pencil: Snippet } = $props();
	const hpBar = $derived(combat.hpBar);
	const hpWhy = $derived(whyHitPoints(s.maxHp, combat.forms.current?.hpBefore, $_));
</script>

<div class="hp-face standing">
	<div class="hp-label">
		<span class="eyebrow">{$_('combat.hp.hitPoints')}</span>{@render pencil()}
	</div>
	<div class="hp-value" use:provenance={hpWhy}>
		{c.play.hp.current}<small>&nbsp;/ {combat.hpMax}</small>{#if c.play.hp.temp > 0}<span
				class="temp"
			>
				+{c.play.hp.temp}
				{$_('combat.hp.temp')}
			</span>{/if}
	</div>
	<div class="hp-does"><HpActs /></div>
	<div class="hp-bar">
		<i class="hp-bar-current" style="width:{hpBar.cur}%"></i><i
			class="hp-bar-temp"
			style="width:{hpBar.tmp}%"
		></i>
	</div>
</div>

<style>
	.hp-face.standing {
		display: grid;
		grid-template:
			'label does' auto
			'value does' 1fr
			'bar bar' auto / 1fr minmax(0, 17rem);
		align-items: center;
		column-gap: var(--space-2);
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-lg);
		padding: var(--space-3) var(--space-4);
	}
	.hp-label {
		grid-area: label;
		display: flex;
		align-items: center;
		color: var(--color-text-muted);
	}
	.hp-value {
		grid-area: value;
		min-width: 0;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-h2);
		line-height: 1.1;
		white-space: nowrap;
	}
	.hp-value small {
		color: var(--color-text-muted);
		font-size: var(--font-size-md);
		font-weight: 500;
	}
	.hp-value .temp {
		font-weight: 600;
		font-size: var(--font-size-body);
		color: var(--color-good);
		margin-inline-start: var(--space-1-5);
	}
	.hp-does {
		grid-area: does;
		min-width: 0;
	}
	.hp-bar {
		grid-area: bar;
		display: flex;
		height: 9px;
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
		overflow: hidden;
		border: var(--border-thin) solid var(--color-border);
	}
	.hp-bar > i {
		display: block;
		height: 100%;
	}
	.hp-bar-current {
		background: var(--color-accent);
	}
	.hp-bar-temp {
		background: var(--color-good);
		box-shadow: -1px 0 0 var(--color-surface);
	}

	/* ---- a narrow block: the number, the bar, then one row of what is pressed ---- */
	@container hp-block (max-width: 26rem) {
		.hp-face.standing {
			grid-template:
				'label' auto
				'value' auto
				'bar' auto
				'does' 1fr / minmax(0, 1fr);
			row-gap: var(--space-1-5);
			align-items: end;
		}
	}
</style>
