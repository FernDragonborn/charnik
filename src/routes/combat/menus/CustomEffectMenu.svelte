<script lang="ts">
	// A modifier of the player's own: what it moves, by how much, for how long.
	import { _ } from '#lib/i18n/index.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { takeFocus } from '#lib/actions/takeFocus.ts';
	import { submitOnEnter } from '#lib/actions/submitOnEnter.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { sanitizeHtml } from '#lib/content/markdown.ts';
	import { MOD_TARGETS, modTargetKey } from '#lib/combat/helpers.ts';
	import { combat } from '../combat-view-model.svelte';
</script>

<div class="menu-panel" use:submitOnEnter={combat.effects.addCustomModifier}>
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
				(combat.effects.newEffectDuration = Math.max(0, combat.effects.newEffectDuration - 1))}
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
		<button class="submit-btn" onclick={combat.effects.addCustomModifier}>
			{$_('combat.menu.add')}
		</button>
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

<style>
	/* duration picker (add-effect + custom-effect) — buttons reuse global .pill-btn; only the row
	   layout, the value text, and the ∞-active tint are picker-specific */
	.dur-picker {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-1) var(--space-3) var(--space-2);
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
</style>
