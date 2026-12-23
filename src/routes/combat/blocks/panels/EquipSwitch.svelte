<script lang="ts">
	// Worn or in hand, said the same way at every width: the name never turns into the opposite action,
	// the track shows which it is.
	import { _ } from '#lib/i18n/index.ts';
	import { provenance } from '#lib/actions/provenance.ts';

	let { on, name, onflip }: { on: boolean; name: string; onflip: () => void } = $props();
</script>

<button
	type="button"
	role="switch"
	class="equip-switch"
	aria-checked={on}
	aria-label={`${name}: ${$_('combat.inventory.equipped')}`}
	use:provenance={$_(on ? 'combat.inventory.unequipHint' : 'combat.inventory.equipHint')}
	onclick={onflip}
>
	<span class="toggle-track" class:on aria-hidden="true"></span>
	{$_('combat.inventory.equipped')}
</button>

<style>
	.equip-switch {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		flex: none;
		min-height: var(--size-8);
		padding: 0 var(--space-1);
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-text-muted);
		font-family: var(--font-body);
		font-size: var(--font-size-xs);
		cursor: pointer;
	}
	.equip-switch[aria-checked='true'] {
		color: var(--color-text);
	}
</style>
