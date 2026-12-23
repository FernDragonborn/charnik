<script lang="ts">
	// Which stack the shot is taken from.
	import { _ } from '#lib/i18n/index.ts';
	import { combat } from '../combat-view-model.svelte';

	const pending = $derived(combat.inventory.shotPending);
</script>

{#if pending}
	<div class="popup-heading eyebrow" style="border: 0">{$_('combat.menu.ammoTitle')}</div>
	{#each pending.stacks as stack (stack.entry.iid)}
		<button class="menu-row" onclick={() => combat.inventory.shootFrom(stack.entry.iid)}>
			<span class="main">{stack.name}</span>
			<span class="meta">×{stack.entry.qty}</span>
		</button>
	{/each}
{/if}
