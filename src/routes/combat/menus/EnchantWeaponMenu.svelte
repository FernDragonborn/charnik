<script lang="ts">
	// Which weapon the spell being cast goes on.
	import { _ } from '#lib/i18n/index.ts';
	import { attackName } from '#lib/combat/helpers.ts';
	import { combat } from '../combat-view-model.svelte';

	const pending = $derived(combat.casting.enchanting);
</script>

{#if pending}
	<div class="popup-heading eyebrow" style="border: 0">
		{$_('combat.menu.enchantTitle', { values: { name: pending.r.name } })}
	</div>
	{#each combat.casting.enchantableWeapons as weapon (weapon.id)}
		<button class="menu-row" onclick={(e) => combat.casting.enchantWith(weapon.id, e)}>
			<span class="main">{attackName(weapon, $_)}</span>
		</button>
	{/each}
{/if}
