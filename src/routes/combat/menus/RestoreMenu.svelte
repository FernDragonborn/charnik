<script lang="ts">
	// Healing and temporary hit points: one number, two ways to spend it.
	import { _ } from '#lib/i18n/index.ts';
	import { takeFocus } from '#lib/actions/takeFocus.ts';
	import { combat } from '../combat-view-model.svelte';
</script>

<!-- healing and temporary hit points: ONE number, Heal on Enter, Temp HP beside it -->
<form
	class="menu-panel"
	onsubmit={(event) => {
		event.preventDefault();
		combat.heal();
	}}
>
	<div class="popup-heading eyebrow" style="border: 0">{$_('combat.hp.hitPoints')}</div>
	<div class="field">
		<!-- the popover exists to take this number, so the caret is already in it -->
		<input
			type="number"
			min="0"
			use:takeFocus
			bind:value={combat.healAmount}
			aria-label={$_('combat.hp.hpAmount')}
		/>
		<button type="submit" class="submit-btn">{$_('combat.hp.heal')}</button>
		<button type="button" class="submit-btn ghost" onclick={combat.setTempHp}>
			{$_('combat.hp.tempHp')}
		</button>
	</div>
	<p class="note">{$_('combat.menu.tempHpNote')}</p>
</form>
