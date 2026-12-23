<script lang="ts">
	// Settings in four sections (`sections.ts`). A wide window shows them as a row over the open one; a
	// narrow one lists them, and each opens as a screen of its own that Back leaves.
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { loadContentStore, content } from '#lib/content/store.svelte.ts';
	import { detectCollisions, isOwnFork } from '#lib/content/sources.svelte.ts';
	import { playersProblemCount } from '#lib/content/problem-owner.ts';
	import { missingBundled } from '#lib/content/packs.svelte.ts';
	import ArticleProse from '#lib/components/ArticleProse.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import GeneralSettings from '#lib/components/settings/GeneralSettings.svelte';
	import RulesSettings from '#lib/components/settings/RulesSettings.svelte';
	import StorageSettings from '#lib/components/settings/StorageSettings.svelte';
	import ContentHealth from '#lib/components/settings/ContentHealth.svelte';
	import SourceManager from '#lib/components/settings/SourceManager.svelte';
	import PackUpdatesSettings from '#lib/components/settings/PackUpdatesSettings.svelte';
	import CollisionManager from '#lib/components/settings/CollisionManager.svelte';
	import PluginsSettings from '#lib/components/settings/PluginsSettings.svelte';
	import ThemesSettings from '#lib/components/settings/ThemesSettings.svelte';
	import TableSettings from '#lib/components/settings/TableSettings.svelte';
	import { table } from '../table/table-view-model.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { deriveHealth } from '#lib/character/health.svelte.ts';
	import { updates } from '#lib/content/remote/updates.svelte.ts';
	import {
		SETTINGS_SECTION_IDS,
		settingsPanelId,
		settingsPlace,
		type SettingsSection,
	} from './sections';

	// the open section is in the address, so a link, a reload and Back all land where they should
	const place = $derived(settingsPlace(page.url.searchParams.get('tab')));
	const section = $derived<SettingsSection>(place?.section ?? 'look');

	onMount(loadContentStore);

	const graph = $derived(content.graph);
	const loaded = $derived(graph !== null);
	// a link that names a panel lands on it, once the content above it has its height
	$effect(() => {
		const panel = place?.panel;
		if (!panel || !loaded) return;
		void tick().then(() =>
			document.getElementById(settingsPanelId(panel))?.scrollIntoView({ block: 'start' }),
		);
	});

	const issueCount = $derived(
		(graph ? playersProblemCount(graph) : 0) + deriveHealth.issues.length,
	);
	const collisions = $derived(graph ? detectCollisions(graph) : []);
	const collisionCount = $derived(collisions.filter((group) => !isOwnFork(group)).length);
	const updateCount = $derived(Object.keys(updates.pending).length);
	const badge = $derived<Partial<Record<SettingsSection, number>>>({
		books: issueCount + collisionCount + updateCount,
	});
	// adding a pack stays folded until one is missing; an update waits on its pack's row above
	const packsHaveNews = $derived(missingBundled.packs.length > 0 || place?.panel === 'updates');
</script>

<svelte:head><title>{$_('nav.settings')} — Charnik</title></svelte:head>

<div class="settings" class:section-open={place !== null}>
	<h1>{$_('nav.settings')}</h1>
	<nav class="sections" aria-label={$_('nav.settings')}>
		{#each SETTINGS_SECTION_IDS as id (id)}
			{@const count = badge[id] ?? 0}
			<a
				class="section-link"
				class:active={section === id}
				aria-current={section === id ? 'page' : undefined}
				href={resolve(`settings?tab=${id}`)}
			>
				<span class="section-name">
					{$_(`settings.section.${id}`)}
					{#if count > 0}<span class="badge">{count}</span>{/if}
				</span>
				<span class="section-about">{$_(`settings.sectionAbout.${id}`)}</span>
			</a>
		{/each}
	</nav>

	<div class="panel">
		<a class="to-sections" href={resolve('settings')}>
			<Icon name="arrow-left" size={13} />
			{$_('nav.settings')}
		</a>
		{#if section === 'look'}
			<div id={settingsPanelId('general')}><GeneralSettings /></div>
			<div id={settingsPanelId('themes')}><ThemesSettings /></div>
		{:else if section === 'rules'}
			<div><RulesSettings /></div>
		{:else if section === 'books'}
			<div id={settingsPanelId('sources')}><SourceManager /></div>
			<details id={settingsPanelId('updates')} class="packs" open={packsHaveNews}>
				<summary>{$_('settings.packs.title')}</summary>
				<PackUpdatesSettings />
			</details>
			<!-- a question only while two books answer for one entry -->
			{#if collisions.length > 0}
				<div id={settingsPanelId('collisions')}><CollisionManager /></div>
			{/if}
			<div id={settingsPanelId('health')}><ContentHealth /></div>
			<div id={settingsPanelId('plugins')}><PluginsSettings /></div>
		{:else}
			<div id={settingsPanelId('data')}><StorageSettings /></div>
			<!-- only where the build has a table to open -->
			{#if table.available && table.hosts}
				<div id={settingsPanelId('table')}><TableSettings /></div>
			{/if}
			<div id={settingsPanelId('about')}>
				<section class="sec-head">
					<h2>Charnik {__APP_VERSION__}</h2>
					<p class="sec-note">{$_('settings.about.license')}</p>
				</section>
				<div class="about-attribution" lang="en">
					<ArticleProse bodyMarkdown={__SRD_ATTRIBUTION__} />
				</div>
			</div>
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
	.sections {
		display: flex;
		gap: var(--space-1);
		border-bottom: var(--border-thin) solid var(--color-border);
		margin-bottom: var(--space-4-5);
	}
	.section-link {
		color: var(--color-text-muted);
		font-size: var(--font-size-body);
		text-decoration: none;
		padding: var(--space-2) var(--space-3);
		border-bottom: var(--border-thick) solid transparent;
		margin-bottom: -1px;
	}
	.section-link:hover {
		color: var(--color-text);
	}
	.section-link.active {
		color: var(--color-text);
		border-bottom-color: var(--color-accent);
	}
	.section-name {
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
	}
	.section-about,
	.to-sections {
		display: none;
	}
	.panel > :global(* + *) {
		margin-top: var(--space-8);
	}
	.panel > :global([id]) {
		scroll-margin-top: var(--space-8);
	}
	.packs summary {
		font-family: var(--font-display);
		font-size: var(--font-size-h6);
		font-weight: 600;
		cursor: pointer;
		margin-bottom: var(--space-2);
	}
	/* a phone's own settings are a list whose rows open screens, and nothing on it is past an edge */
	@media (max-width: 640px) {
		.sections {
			flex-direction: column;
			gap: 0;
			border-bottom: 0;
		}
		.section-link,
		.section-link.active {
			color: var(--color-text);
			padding: var(--space-3) 0;
			border-bottom: var(--border-thin) solid var(--color-border);
		}
		.section-name {
			font-weight: 600;
		}
		.section-about {
			display: block;
			color: var(--color-text-muted);
			font-size: var(--font-size-sm);
			margin-top: var(--space-1);
		}
		.section-open .sections,
		.section-open h1,
		.settings:not(.section-open) .panel {
			display: none;
		}
		.to-sections {
			display: inline-flex;
			align-items: center;
			gap: var(--space-2);
			min-height: var(--size-8);
			color: var(--color-text-muted);
			text-decoration: none;
		}
		.panel > .to-sections + :global(*) {
			margin-top: var(--space-3);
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
