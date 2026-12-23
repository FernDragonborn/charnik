<script lang="ts">
	// Which standard actions the panel shows.
	import { _ } from '#lib/i18n/index.ts';
	import EyeIcon from '#lib/components/EyeIcon.svelte';
	import { ACTION_PRESET } from '#lib/combat/actions.ts';
	import MenuHeading from './MenuHeading.svelte';
	import { combat } from '../combat-view-model.svelte';

	const actions = $derived(combat.actionList.actions);
	const hiddenActions = $derived(combat.actionList.hiddenActions);
</script>

<MenuHeading onclose={() => (combat.overlay = null)}>{$_('combat.menu.whichActions')}</MenuHeading>
<!-- like the features' presets: each WRITES the eyes below, so what it did reads back there -->
<div class="view-presets">
	{#each Object.values(ACTION_PRESET) as preset (preset)}
		<button class="pill-btn" onclick={() => combat.actionList.applyActionPreset(preset)}>
			{$_(`combat.menu.actionsPreset.${preset}`)}
		</button>
	{/each}
</div>
{#each actions as a (a.id)}
	<button class="menu-row" onclick={() => combat.actionList.toggleActionHidden(a.id)}>
		<span class="passive-eye" class:on={!hiddenActions[a.id]}>
			<EyeIcon on={!hiddenActions[a.id]} />
		</span><span class="main">{$_(a.nameKey)}</span>{#if hiddenActions[a.id]}<span class="meta">
				{$_('combat.menu.hidden')}
			</span>{/if}
	</button>
{/each}
