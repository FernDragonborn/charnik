<script lang="ts">
	// Settings — content management first (the PLAN's "Content sources, collisions, rule options").
	// Theme/system/language switches live in the top bar already; this page owns the heavier content
	// controls: health diagnostics, two-dimensional source filtering, and collision resolution.
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { walkInlineOptions } from '#lib/util/option-walk.ts';
	import { loadContentStore, content } from '#lib/content/store.svelte.ts';
	import { detectCollisions, isOwnFork } from '#lib/content/sources.svelte.ts';
	import ArticleProse from '#lib/components/ArticleProse.svelte';
	import GeneralSettings from '#lib/components/settings/GeneralSettings.svelte';
	import StorageSettings from '#lib/components/settings/StorageSettings.svelte';
	import ContentHealth from '#lib/components/settings/ContentHealth.svelte';
	import SourceManager from '#lib/components/settings/SourceManager.svelte';
	import CollisionManager from '#lib/components/settings/CollisionManager.svelte';
	import PluginsSettings from '#lib/components/settings/PluginsSettings.svelte';
	import ThemesSettings from '#lib/components/settings/ThemesSettings.svelte';
	import TableSettings from '#lib/components/settings/TableSettings.svelte';
	import { table } from '../table/table-view-model.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { deriveHealth } from '#lib/character/health.svelte.ts';
	import { updates } from '#lib/content/remote/updates.svelte.ts';

	const TAB_IDS = [
		'general',
		'themes',
		'data',
		'health',
		'sources',
		'collisions',
		'plugins',
		'table',
		'about',
	] as const;
	type Tab = (typeof TAB_IDS)[number];

	// `?tab=` makes a tab LINKABLE, which is what the "Rules update" chip needs: it used to point at
	// `/settings` and land on General, so the one panel that knows about the waiting update was still
	// a click away — and clicking the chip while already in Settings did nothing at all, since the URL
	// never changed. A tab a link can name fixes both.
	const urlTab = $derived(TAB_IDS.find((id) => id === page.url.searchParams.get('tab')));
	let tab = $state<Tab>('general');
	$effect(() => {
		// a link to a tab this build does not have lands on the first one
		if (urlTab && (urlTab !== 'table' || (table.available && table.hosts))) tab = urlTab;
	});

	onMount(loadContentStore);

	const tabDomId = (id: string) => `settings-tab-${id}`;
	// the strip scrolls sideways on a phone, and a link or a reload may open a tab past its edge
	$effect(() => {
		document.getElementById(tabDomId(tab))?.scrollIntoView({ block: 'nearest', inline: 'center' });
	});
	// the open tab is in the address, so a reload and a shared link land on it
	function pick(id: Tab): void {
		tab = id;
		void goto(resolve(`settings?tab=${id}`), { replace: true, reset: false });
	}

	const graph = $derived(content.graph);
	// badge counts on the tabs
	// the badge must count EVERYTHING the panel shows, derive-time issues included — otherwise a
	// per-character content problem sits in a tab with no hint that it's worth opening
	const issueCount = $derived(
		(graph ? graph.issues.length + graph.metaIssues.length + graph.driftItems.length : 0) +
			deriveHealth.issues.length,
	);
	const collisionCount = $derived(
		graph ? detectCollisions(graph).filter((group) => !isOwnFork(group)).length : 0,
	);

	// a tab's NAME derives from its id (`settings.tab.<id>`), so a tab is spelled in one place
	const TABS = $derived<{ id: Tab; badge?: () => number }[]>([
		{ id: 'general' },
		{ id: 'themes' },
		{ id: 'data' },
		{ id: 'health', badge: () => issueCount },
		// the pack panel lives in this tab, so a waiting update is a reason to open it
		{ id: 'sources', badge: () => Object.keys(updates.pending).length },
		{ id: 'collisions', badge: () => collisionCount },
		{ id: 'plugins' },
		// only where the build has a table to open
		...(table.available && table.hosts ? [{ id: 'table' as const }] : []),
		{ id: 'about' },
	]);
</script>

<svelte:head><title>{$_('nav.settings')} — Charnik</title></svelte:head>

<div class="settings">
	<h1>{$_('nav.settings')}</h1>
	<div class="tabs" role="tablist" aria-label={$_('nav.settings')}>
		{#each TABS as t (t.id)}
			<button
				role="tab"
				id={tabDomId(t.id)}
				class="tab"
				class:active={tab === t.id}
				aria-selected={tab === t.id}
				aria-controls="settings-panel"
				tabindex={tab === t.id ? 0 : -1}
				onclick={() => pick(t.id)}
				onkeydown={(event) =>
					walkInlineOptions(event, {
						ids: TABS.map(({ id }) => id),
						previewId: t.id,
						onpreview: (next) => {
							pick(next as Tab);
							document.getElementById(tabDomId(next))?.focus();
						},
					})}
			>
				{$_(`settings.tab.${t.id}`)}
				{#if t.badge && t.badge() > 0}<span class="badge">{t.badge()}</span>{/if}
			</button>
		{/each}
	</div>

	<div class="panel" role="tabpanel" id="settings-panel" aria-labelledby={tabDomId(tab)}>
		{#if tab === 'general'}
			<GeneralSettings />
		{:else if tab === 'themes'}
			<ThemesSettings />
		{:else if tab === 'data'}
			<StorageSettings />
		{:else if tab === 'health'}
			<ContentHealth />
		{:else if tab === 'sources'}
			<SourceManager />
		{:else if tab === 'collisions'}
			<CollisionManager />
		{:else if tab === 'table' && table.available && table.hosts}
			<TableSettings />
		{:else if tab === 'about'}
			<section class="sec-head">
				<h2>Charnik {__APP_VERSION__}</h2>
				<p class="sec-note">{$_('settings.about.license')}</p>
			</section>
			<div class="about-attribution" lang="en">
				<ArticleProse bodyMarkdown={__SRD_ATTRIBUTION__} />
			</div>
		{:else}
			<PluginsSettings />
		{/if}
	</div>
</div>

<style>
	.settings {
		max-width: 820px;
	}
	.about-attribution {
		max-inline-size: 65ch;
		line-height: 1.6;
	}
	.about-attribution :global(h1) {
		font-family: var(--font-display);
		font-size: var(--font-size-lg);
	}
	.about-attribution :global(h2) {
		font-family: var(--font-display);
		font-size: var(--font-size-md);
	}
	h1 {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-h4);
		margin: 0 0 var(--space-4);
	}
	.tabs {
		display: flex;
		gap: var(--space-1);
		border-bottom: var(--border-thin) solid var(--color-border);
		margin-bottom: var(--space-4-5);
	}
	.tab {
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
		font-family: var(--font-body);
		font-size: var(--font-size-body);
		background: transparent;
		border: 0;
		border-bottom: var(--border-thick) solid transparent;
		color: var(--color-text-muted);
		padding: var(--space-2) var(--space-3);
		cursor: pointer;
		margin-bottom: -1px;
	}
	.tab:hover {
		color: var(--color-text);
	}
	.tab.active {
		color: var(--color-text);
		border-bottom-color: var(--color-accent);
	}
	/* The full row of tabs measures ~530px. Narrower than that it scrolls sideways rather than wrapping
	   into rows, because a wrapped row's active underline would float mid-panel instead of sitting on
	   the strip's own bottom border. */
	@media (max-width: 640px) {
		.tabs {
			overflow-x: auto;
		}
		.tab {
			flex: 0 0 auto;
			white-space: nowrap;
		}
	}
	.badge {
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		min-width: var(--size-4);
		text-align: center;
		padding: 1px var(--space-1);
		border-radius: var(--radius-full);
		background: var(--color-warning);
		color: var(--color-warning-text);
	}
</style>
