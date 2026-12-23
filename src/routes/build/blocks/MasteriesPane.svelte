<script lang="ts">
	// Weapon mastery (2024): which KINDS of weapon this character has drilled. The weapon's mastery
	// property is shipped data on every 2024 weapon and does nothing until a feature unlocks that
	// kind for you — so this is the pane that makes the property mean something, and the attack row
	// prints the mastery exactly when a pick here says it may be used.
	//
	// The picker of the long lists, sectioned by the PROPERTY: it is what a weapon is drilled for, so
	// what it does is said once over the weapons that carry it, and a weapon's article opens as a
	// spell's does. At the cap a take replaces the oldest pick, as in every capped grant here.
	import { _ } from '#lib/i18n/index.ts';
	import { build, rowName } from '../build-view-model.svelte';
	import { itemTagLabel } from '#lib/content/item-tags.ts';
	import { describedPlainProse } from '#lib/content/overrides.svelte.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { rowDetail } from '../rows';
	import SectionedPicker from './SectionedPicker.svelte';
	const b = build;

	const cap = $derived(b.masteryPicks.cap);
	const picks = $derived(b.masteryPicks.picks);
	const options = $derived(b.masteryPicks.options);

	let query = $state('');
	let previewId = $state<string | null>(null);

	const sections = $derived(
		Object.entries(Object.groupBy(options, (row) => b.masteryPicks.propertyOf(row.data.id)))
			.map(([property, rows = []]) => {
				const rule = b.masteryPicks.propertyRowOf(rows[0]?.data.id ?? '');
				return {
					key: property,
					label: rule ? rowName(rule) : itemTagLabel(property, $_),
					note: rule ? describedPlainProse(rule, app.activeLocale) : '',
					rows,
				};
			})
			.sort((a, z) => a.label.localeCompare(z.label, app.activeLocale)),
	);
	const takenIds = $derived(
		options.filter((row) => picks.includes(row.data.id)).map((row) => row.effectiveId),
	);
	const detail = $derived(rowDetail(previewId ? b.row(previewId) : undefined, 'item'));
	const take = (ref: string) => {
		const row = options.find((option) => option.effectiveId === ref);
		if (row) b.masteryPicks.toggle(row.data.id);
	};
</script>

{#if cap === 0}
	<p class="subtext">{$_('build.masteries.none')}</p>
{:else}
	<div class="counts">
		<span class={['tag', picks.length < cap && 'accent']}>
			{$_('build.masteries.picks', { values: { chosen: picks.length, cap } })}
		</span>
		<span class="subtext">{$_('build.masteries.hint')}</span>
	</div>
	{#if options.length}
		<SectionedPicker
			{sections}
			bind:query
			{previewId}
			{takenIds}
			initiallyOpen={sections.map((section) => section.key)}
			onpreview={(id) => (previewId = id)}
			ontake={take}
			{detail}
			placeholder={$_('build.masteries.search')}
		/>
	{:else}
		<p class="subtext">{$_('build.masteries.noWeapons')}</p>
	{/if}
{/if}

<style>
	.counts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1-5);
		flex: none;
	}
</style>
