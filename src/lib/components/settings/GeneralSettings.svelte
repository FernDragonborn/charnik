<script lang="ts">
	import { toast } from '#lib/toast/toast.ts';
	// Appearance & language settings: theme, UI locale, the compendium/search edition filter — and
	// the one RULE option that lives here, because it is a table's house ruling rather than a
	// character's: how a crit doubles damage.
	// All bind straight to the `app` store — which persists to localStorage and is mirrored onto
	// <html> by the root layout — so a choice here is live AND survives a reload. (The system a NEW
	// character is built under is chosen on the Build page, not here.)
	import Icon, { type IconName } from '../Icon.svelte';
	import { provenance } from '#lib/actions/provenance.ts';
	import { app, type SystemId } from '#lib/stores/app.svelte.ts';
	import {
		BUILT_IN_THEME,
		THEME_KIND,
		THEME_MODES,
		themeKindOf,
		type ThemeMode,
	} from '#lib/styles/theme-choice.ts';
	import { SYSTEMS, SYSTEM_LABELS } from '#lib/rules/pipeline.ts';
	import { LOCALES, _ } from '#lib/i18n/index.ts';
	import { CRIT_METHOD, type CritMethod } from '#lib/rules/dice.ts';
	import { REDUCE_MOTION_CHOICES } from '#lib/util/motion.ts';

	// a closed vocabulary: the id is the fact, and its name and hint are catalog entries derived from
	// it, so a method is spelled in exactly one place (docs/internals/ui.md ▸ Strings live in the catalogs)
	const CRIT_METHODS: CritMethod[] = [CRIT_METHOD.classic, CRIT_METHOD.loyal];

	const MODE_ICON: Record<ThemeMode, IconName> = {
		system: 'sun-moon',
		light: 'sun',
		dark: 'moon',
	};
	// each pick offers the built-in of its kind first, then every theme of that kind
	const picks = $derived(
		[THEME_KIND.light, THEME_KIND.dark].map((kind) => ({
			kind,
			field: kind === THEME_KIND.light ? ('lightTheme' as const) : ('darkTheme' as const),
			themes: [
				{
					id: BUILT_IN_THEME[kind],
					name: $_(`settings.theme${kind === THEME_KIND.light ? 'Light' : 'Dark'}`),
				},
				...app.customThemes.filter((t) => themeKindOf(t.id, app.customThemes) === kind),
			],
		})),
	);

	// An edition may be toggled off to hide it from the compendium/search, but never the last one
	// (that would blank all content) — keep at least one active.
	function toggleEdition(id: SystemId) {
		const on = app.activeEditions.includes(id);
		if (on && app.activeEditions.length === 1) {
			// the press is answered, not swallowed: it says why the last edition stays
			toast($_('settings.editionLastKept'));
			return;
		}
		app.activeEditions = on
			? app.activeEditions.filter((e) => e !== id)
			: [...app.activeEditions, id];
	}
</script>

<section class="sec-head">
	<h2>{$_('settings.general.title')}</h2>
	<p class="sec-note">{$_('settings.general.blurb')}</p>
</section>

<div class="setting-row">
	<span class="setting-label">{$_('settings.theme')}</span>
	<div class="setting-options">
		{#each THEME_MODES as mode (mode)}
			<button
				class="pill-btn"
				class:accent={app.themeMode === mode}
				aria-pressed={app.themeMode === mode}
				onclick={() => (app.themeMode = mode)}
				><Icon name={MODE_ICON[mode]} size={13} />
				{$_(`settings.general.themeMode.${mode}`)}</button
			>
		{/each}
	</div>
</div>

{#each picks as pick (pick.kind)}
	<div class="setting-row">
		<label class="setting-label" for="theme-pick-{pick.kind}"
			>{$_(`settings.general.themePick.${pick.kind}`)}</label
		>
		<div class="setting-options">
			<select
				id="theme-pick-{pick.kind}"
				class="text-field theme-pick"
				bind:value={app[pick.field]}
			>
				{#each pick.themes as theme (theme.id)}
					<option value={theme.id}>{theme.name}</option>
				{/each}
			</select>
		</div>
	</div>
{/each}

<div class="setting-row">
	<span class="setting-label">{$_('settings.language')}</span>
	<div class="setting-options">
		{#each LOCALES as l (l.id)}
			<button
				class="pill-btn"
				class:accent={app.activeLocale === l.id}
				onclick={() => (app.activeLocale = l.id)}>{l.label}</button
			>
		{/each}
	</div>
</div>

<div class="setting-row">
	<span class="setting-label">{$_('settings.general.editions')}</span>
	<div class="setting-options">
		{#each SYSTEMS as sys (sys)}
			<button
				class="pill-btn"
				class:accent={app.activeEditions.includes(sys)}
				aria-pressed={app.activeEditions.includes(sys)}
				onclick={() => toggleEdition(sys)}>{SYSTEM_LABELS[sys]}</button
			>
		{/each}
	</div>
</div>

<div class="setting-row">
	<span class="setting-label">{$_('settings.general.crit')}</span>
	<div class="setting-options">
		{#each CRIT_METHODS as method (method)}
			<button
				class="pill-btn"
				class:accent={app.critMethod === method}
				use:provenance={$_(`settings.general.critHint.${method}`)}
				onclick={() => (app.critMethod = method)}
				>{$_(`settings.general.critName.${method}`)}</button
			>
		{/each}
	</div>
</div>
<p class="sec-note crit-note">{$_('settings.general.critNote')}</p>

<div class="setting-row">
	<span class="setting-label">{$_('settings.general.reduceMotion')}</span>
	<div class="setting-options">
		{#each REDUCE_MOTION_CHOICES as choice (choice)}
			<button
				class="pill-btn"
				class:accent={app.reduceMotion === choice}
				aria-pressed={app.reduceMotion === choice}
				onclick={() => (app.reduceMotion = choice)}
				>{$_(`settings.general.reduceMotionName.${choice}`)}</button
			>
		{/each}
	</div>
</div>
<p class="sec-note crit-note">{$_('settings.general.reduceMotionNote')}</p>

<style>
	/* rows use the global .setting-row / .setting-label / .setting-options (components.css) */
	.theme-pick {
		font-size: var(--font-size-sm);
		padding: var(--space-1) var(--space-2);
		min-inline-size: 14rem;
		cursor: pointer;
	}
	.crit-note {
		margin-top: var(--space-1-5);
	}
</style>
