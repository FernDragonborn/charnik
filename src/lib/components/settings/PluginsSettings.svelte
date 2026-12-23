<script lang="ts">
	// Settings ▸ Plugins — the L3 sandbox lifecycle UI (docs/internals/plugins.md §6): discovered plugin list
	// with manifest info + status, per-plugin enable behind the consent dialog, the global kill
	// switch, and a refresh re-scan. Desktop-only (PLG-SEC 21) — the web build shows an explainer.
	// Broken folders are listed with their problem, never silently skipped.
	import Icon from '../Icon.svelte';
	import { provenance } from '#lib/actions/provenance.ts';
	import { _ } from '#lib/i18n/index.ts';
	import {
		plugins,
		refreshPlugins,
		consentAndEnable,
		disablePlugin,
		enableConsented,
		forgetPlugin,
		setKillSwitch,
		pluginStatus,
		type PluginStatus,
	} from '#lib/effects/plugin-store.svelte.ts';
	import {
		LOCAL_ORIGIN,
		pluginDescription,
		type DiscoveredPlugin,
	} from '#lib/effects/plugin-host.ts';
	import { content } from '#lib/content/store.svelte.ts';
	import { tokensOf } from '#lib/content/loader.ts';
	import { localizedName } from '#lib/content/detail.ts';
	import PluginConsentDialog from './PluginConsentDialog.svelte';
	import { app } from '#lib/stores/app.svelte.ts';

	let consentFor = $state<DiscoveredPlugin | null>(null);

	const statusKey: Record<PluginStatus, string> = {
		broken: 'settings.plugins.status.broken',
		needs_consent: 'settings.plugins.status.needsConsent',
		code_changed: 'settings.plugins.status.codeChanged',
		disabled: 'settings.plugins.status.disabled',
		enabled: 'settings.plugins.status.enabled',
	};
	/** What the button offers per status — a consent-pending plugin is reviewed, not just flipped. */
	const actionKey: Record<PluginStatus, string> = {
		broken: '',
		needs_consent: 'settings.plugins.review',
		code_changed: 'settings.plugins.review',
		disabled: 'settings.plugins.enable',
		enabled: 'settings.plugins.disable',
	};

	async function toggle(p: DiscoveredPlugin) {
		const status = pluginStatus(p, plugins.prefs);
		if (status === 'enabled') await disablePlugin(p.namespace, app.activeLocale);
		else if (status === 'disabled') await enableConsented(p, app.activeLocale);
		else if (status === 'needs_consent' || status === 'code_changed') consentFor = p;
	}

	/** The rows of the enabled packs whose tokens name this plugin: what leaving it off leaves as text. */
	function neededFor(namespace: string): { name: string; kind: string }[] {
		const token = `plugin:${namespace}:`;
		return (content.graph?.rows ?? [])
			.filter((row) => tokensOf(row).some((t) => t.startsWith(token)))
			.map((row) => ({
				name: localizedName(row, app.activeLocale),
				kind: $_(`contentType.${row.type}`, { default: row.type }),
			}));
	}

	async function acceptConsent() {
		if (consentFor) await consentAndEnable(consentFor, app.activeLocale);
		consentFor = null;
	}
</script>

<section class="sec-head">
	<h2 data-setting="settings.plugins.title">{$_('settings.plugins.title')}</h2>
	<p class="sec-note">{$_('settings.plugins.desc')}</p>
</section>

{#if !plugins.supported}
	<p class="empty">{$_('settings.plugins.webOnly')}</p>
{:else}
	<div class="setting-row">
		<span class="setting-label">{$_('settings.plugins.killSwitch')}</span>
		<div class="setting-options">
			<button
				class="pill-btn"
				class:accent={plugins.prefs.killSwitch}
				onclick={() => setKillSwitch(!plugins.prefs.killSwitch, app.activeLocale)}
			>
				{plugins.prefs.killSwitch
					? $_('settings.plugins.killSwitchOn')
					: $_('settings.plugins.killSwitchOff')}
			</button>
			<button class="pill-btn" onclick={refreshPlugins}>{$_('settings.plugins.refresh')}</button>
		</div>
	</div>

	{#if plugins.discovered.length === 0}
		<p class="empty">{$_('settings.plugins.none')}</p>
	{:else}
		<div class="plugin-list">
			<!-- keyed by origin TOO: a namespace claimed by two providers is listed twice on purpose
			     (the loser carries the conflict), so the namespace alone is no longer unique -->
			{#each plugins.discovered as p (`${p.origin}/${p.namespace}`)}
				{@const status = pluginStatus(p, plugins.prefs)}
				{@const loadErr = plugins.loadErrors[p.namespace]}
				<div class="plugin-row" class:dim={status === 'broken' || plugins.prefs.killSwitch}>
					<div class="plugin-meta">
						<div class="plugin-name">
							{p.manifest?.name ?? p.namespace}
							{#if p.manifest}<span class="plugin-version">v{p.manifest.version}</span>{/if}
						</div>
						<div class="plugin-sub">
							<span class="mono">{p.namespace}</span>
							{#if p.manifest?.author}· {p.manifest.author}{/if}
							{#if p.origin !== LOCAL_ORIGIN}·
								{$_('settings.plugins.originPack', { values: { pack: p.origin } })}{/if}
						</div>
						{#if p.problem}
							<div class="plugin-problem">{p.problem}</div>
						{:else if loadErr}
							<div class="plugin-problem"><Icon name="triangle-alert" size={13} /> {loadErr}</div>
						{:else if pluginDescription(p.manifest, app.activeLocale)}
							<div class="plugin-desc">{pluginDescription(p.manifest, app.activeLocale)}</div>
						{/if}
					</div>
					<!-- a row carrying its OWN problem (the duplicate-namespace loser) says that, not
					     "load failed": `loadErrors` is keyed by NAMESPACE, so the winner's failure would
					     otherwise label the loser too, contradicting the reason printed above. -->
					{#if loadErr && !p.problem}
						<span class="status status-broken">{$_('settings.plugins.status.loadFailed')}</span>
					{:else}
						<span class="status status-{status}">{$_(statusKey[status])}</span>
					{/if}
					{#if status !== 'broken'}
						<button class="pill-btn" class:accent={status === 'enabled'} onclick={() => toggle(p)}>
							{$_(actionKey[status])}
						</button>
					{/if}
					<!-- the way out of a consent: disabling only stops it for now, and the button above then
					     re-enables it with no dialog. Offered wherever a consent is on record. -->
					{#if plugins.prefs.consent[p.namespace] !== undefined}
						<button
							class="pill-btn"
							use:provenance={$_('settings.plugins.forgetTitle')}
							onclick={() => forgetPlugin(p.namespace)}
						>
							{$_('settings.plugins.forget')}
						</button>
					{/if}
				</div>
			{/each}
		</div>
	{/if}
{/if}

{#if consentFor}
	<PluginConsentDialog
		plugin={consentFor}
		codeChanged={pluginStatus(consentFor, plugins.prefs) === 'code_changed'}
		neededFor={neededFor(consentFor.namespace)}
		onAccept={acceptConsent}
		onCancel={() => (consentFor = null)}
	/>
{/if}

<style>
	.empty {
		color: var(--color-text-muted);
		font-size: var(--font-size-md);
	}
	.plugin-list {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin-top: var(--space-4);
	}
	.plugin-row {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-md);
		padding: var(--space-3) var(--space-4);
	}
	.plugin-row.dim {
		opacity: 0.65;
	}
	.plugin-meta {
		flex: 1;
		min-width: 0;
	}
	.plugin-name {
		font-weight: 600;
		color: var(--color-text);
	}
	.plugin-version {
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
		margin-inline-start: var(--space-2);
	}
	.plugin-sub {
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
		margin-top: var(--space-0-5);
	}
	.mono {
		font-family: var(--font-mono);
	}
	.plugin-desc {
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
		margin-top: var(--space-1);
	}
	.plugin-problem {
		font-size: var(--font-size-sm);
		color: var(--color-warning);
		margin-top: var(--space-1);
	}
	.status {
		flex: none;
		font-size: var(--font-size-xs);
		font-family: var(--font-mono);
		padding: var(--space-0-5) var(--space-2);
		border-radius: var(--radius-full);
		border: var(--border-thin) solid var(--color-border);
		color: var(--color-text-muted);
	}
	.status-enabled {
		color: var(--color-success);
		border-color: currentcolor;
	}
	.status-broken,
	.status-code_changed {
		color: var(--color-warning);
		border-color: currentcolor;
	}
</style>
