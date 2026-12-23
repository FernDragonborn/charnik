<script lang="ts">
	// Which features the panel shows.
	import { _ } from '#lib/i18n/index.ts';
	import EyeIcon from '#lib/components/EyeIcon.svelte';
	import { localizedName } from '#lib/content/detail.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { FEATURE_PRESET } from '#lib/character/features.ts';
	import MenuHeading from './MenuHeading.svelte';
	import { combat } from '../combat-view-model.svelte';
</script>

<MenuHeading onclose={() => (combat.overlay = null)}>{$_('combat.menu.whichFeatures')}</MenuHeading>
<!-- The presets WRITE the eyes below rather than filtering past them, so there is one answer
     to "is this shown" and a player can see and undo what a press did. -->
<div class="view-presets">
	<button class="pill-btn" onclick={() => combat.featureView.applyPreset(FEATURE_PRESET.all)}>
		{$_('combat.menu.featuresAll')}
	</button>
	<button class="pill-btn" onclick={() => combat.featureView.applyPreset(FEATURE_PRESET.newest)}>
		{$_('combat.menu.featuresNewest')}
	</button>
	{#each combat.featureView.classes as className (className)}
		<button
			class="pill-btn"
			onclick={() => combat.featureView.applyPreset(FEATURE_PRESET.class, className)}
		>
			{className}
		</button>
	{/each}
</div>
{#each combat.featureView.newestFirst as f, i (`${f.row.effectiveId}:${i}`)}
	{@const id = f.row.effectiveId}
	<button class="menu-row" onclick={() => combat.featureView.toggleHidden(id)}>
		<span class="passive-eye" class:on={!combat.featureView.isHidden(id)}>
			<EyeIcon on={!combat.featureView.isHidden(id)} />
		</span><span class="main">
			{localizedName(f.row, app.activeLocale)}
		</span>{#if combat.featureView.isHidden(id)}<span class="meta">
				{$_('combat.menu.hidden')}
			</span>{/if}
	</button>
{/each}
