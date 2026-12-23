<script lang="ts">
	// Which coins the inventory shows, and whether coins weigh and ammunition is counted.
	import { _ } from '#lib/i18n/index.ts';
	import Switch from '#lib/components/Switch.svelte';
	import EyeIcon from '#lib/components/EyeIcon.svelte';
	import { COINS } from '#lib/rules/currency.ts';
	import { combat } from '../combat-view-model.svelte';
</script>

<div class="popup-heading eyebrow" style="border: 0">{$_('combat.menu.coinsTitle')}</div>
{#each COINS as coin (coin.id)}
	<button class="menu-row" onclick={() => combat.inventory.toggleCoin(coin.id)}>
		<span class="passive-eye" class:on={combat.inventory.isCoinShown(coin.id)}>
			<EyeIcon on={combat.inventory.isCoinShown(coin.id)} />
		</span><span class="main">{$_(`coinNameLong.${coin.id}`)}</span>
		<span class="meta">{$_(`coinName.${coin.id}`)}</span>
	</button>
{/each}
<div class="coin-weight">
	<Switch
		on={combat.inventory.weighsCoins}
		title={$_('combat.menu.coinWeight')}
		onclick={combat.inventory.toggleCoinWeight}
	/>
	<span class="main">{$_('combat.menu.coinWeight')}</span>
</div>
<p class="note" style="padding: 2px 13px 6px">{$_('combat.menu.coinWeightNote')}</p>
<div class="popup-heading eyebrow">{$_('combat.menu.ammunitionTitle')}</div>
<div class="coin-weight">
	<Switch
		on={combat.inventory.tracksAmmunition}
		title={$_('combat.menu.trackAmmunition')}
		onclick={combat.inventory.toggleAmmunitionTracking}
	/>
	<span class="main">{$_('combat.menu.trackAmmunition')}</span>
</div>
<p class="note" style="padding: 2px 13px 6px">{$_('combat.menu.trackAmmunitionNote')}</p>
