<script lang="ts">
	import { sayIfFails, toast } from '#lib/toast/toast.ts';
	// Language, type size, movement and the finger's hold. All bind straight to the `app` store, which
	// persists to localStorage and is mirrored onto <html> by the root layout, so a choice is live and
	// survives a reload. The language file's own explanation stands in the window that adds one.
	import Icon from '../Icon.svelte';
	import { provenance } from '#lib/actions/provenance.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { _, type LocaleMeta } from '#lib/i18n/index.ts';
	import {
		addLocaleFile,
		installedLocales,
		isDroppedLocale,
		removeLocale,
	} from '#lib/i18n/dropped-locales.svelte.ts';
	import ConfirmDialog from '../ConfirmDialog.svelte';
	import DialogShell from '../DialogShell.svelte';
	import SegmentedChoice from '../SegmentedChoice.svelte';
	import { getUserStorage } from '#lib/storage/provider.ts';
	import { REDUCE_MOTION_CHOICES } from '#lib/util/motion.ts';
	import { TOUCH_HOLD_CHOICES } from '#lib/util/touch-hold.ts';
	import { PLAY_MENU_CHOICES, TAB_NAMES_CHOICES } from '#lib/util/phone-screen.ts';
	import { TEXT_SIZE_CHOICES } from '#lib/util/text-size.ts';

	let localeInput = $state<HTMLInputElement>();
	let adding = $state(false);
	let removing = $state<LocaleMeta | null>(null);

	async function onLocaleFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = ''; // the same file may be picked again after it is fixed
		if (!file) return;
		adding = false;
		const added = await addLocaleFile(getUserStorage(), file.name, await file.text());
		if (typeof added === 'string') {
			toast($_('settings.languages.refused', { values: { file: file.name } }), {
				description: $_(`settings.languages.problem.${added}`),
			});
			return;
		}
		toast.success($_('settings.languages.added', { values: { name: added.meta.label } }), {
			...(added.dropped
				? {
						description: $_('settings.languages.dropped', {
							values: { count: added.dropped },
						}),
					}
				: {}),
		});
	}

	function removeLanguage() {
		const gone = removing;
		removing = null;
		if (gone)
			sayIfFails($_('settings.languages.removeFailed'), removeLocale(getUserStorage(), gone.id));
	}
</script>

<section class="sec-head">
	<h2>{$_('settings.general.title')}</h2>
	<p class="sec-note">{$_('settings.general.blurb')}</p>
</section>

<div class="setting-row">
	<span class="setting-label" data-setting="settings.language">{$_('settings.language')}</span>
	<div class="setting-options">
		{#each installedLocales as l (l.id)}
			<button
				class="pill-btn"
				class:accent={app.activeLocale === l.id}
				aria-pressed={app.activeLocale === l.id}
				lang={l.id}
				onclick={() => (app.activeLocale = l.id)}
			>
				{l.label}
			</button>
			{#if isDroppedLocale(l.id)}
				<button
					class="btn ghost"
					aria-label={$_('settings.languages.remove', { values: { name: l.label } })}
					use:provenance={$_('settings.languages.remove', { values: { name: l.label } })}
					onclick={() => (removing = l)}
				>
					<Icon name="x" size={13} />
				</button>
			{/if}
		{/each}
		<button class="btn ghost" onclick={() => (adding = true)}>
			<Icon name="plus" size={13} />
			{$_('settings.languages.add')}
		</button>
		<input
			bind:this={localeInput}
			type="file"
			accept="application/json,.json"
			hidden
			onchange={onLocaleFile}
		/>
	</div>
</div>

{#if adding}
	<DialogShell
		titleId="add-language-title"
		title={$_('settings.languages.add')}
		subtitle={$_('settings.languages.note')}
		width="min(440px, calc(100vw - 2 * var(--space-4)))"
		onDismiss={() => (adding = false)}
	>
		<div class="dialog-foot">
			<button class="btn primary" onclick={() => localeInput?.click()}>
				<Icon name="upload" size={13} />
				{$_('settings.languages.pickFile')}
			</button>
		</div>
	</DialogShell>
{/if}

{#if removing}
	<ConfirmDialog
		ask={$_('settings.languages.removeAsk')}
		title={removing.label}
		message={$_('settings.languages.removeBody')}
		confirmLabel={$_('settings.languages.removeConfirm')}
		danger
		onConfirm={removeLanguage}
		onCancel={() => (removing = null)}
	/>
{/if}

<div class="setting-row">
	<span class="setting-label" data-setting="settings.general.reduceMotion">
		{$_('settings.general.reduceMotion')}
	</span>
	<div class="setting-options">
		<SegmentedChoice
			label={$_('settings.general.reduceMotion')}
			value={app.reduceMotion}
			choices={REDUCE_MOTION_CHOICES.map((id) => ({
				id,
				label: $_(`settings.general.reduceMotionName.${id}`),
			}))}
			onpick={(id) => (app.reduceMotion = id)}
		/>
	</div>
</div>
<p class="sec-note row-note">{$_('settings.general.reduceMotionNote')}</p>

<div class="setting-row">
	<span class="setting-label" data-setting="settings.general.textSize">
		{$_('settings.general.textSize')}
	</span>
	<div class="setting-options">
		<SegmentedChoice
			label={$_('settings.general.textSize')}
			value={app.textSize}
			choices={TEXT_SIZE_CHOICES.map((id) => ({
				id,
				label: $_(`settings.general.textSizeName.${id}`),
			}))}
			onpick={(id) => (app.textSize = id)}
		/>
	</div>
</div>
<p class="sec-note row-note">{$_('settings.general.textSizeNote')}</p>

<div class="setting-row">
	<span class="setting-label" data-setting="settings.general.touchHold">
		{$_('settings.general.touchHold')}
	</span>
	<div class="setting-options">
		<SegmentedChoice
			label={$_('settings.general.touchHold')}
			value={app.touchHold}
			choices={TOUCH_HOLD_CHOICES.map((id) => ({
				id,
				label: $_(`settings.general.touchHoldName.${id}`),
			}))}
			onpick={(id) => (app.touchHold = id)}
		/>
	</div>
</div>
<p class="sec-note row-note">{$_('settings.general.touchHoldNote')}</p>

<div class="setting-row">
	<span class="setting-label" data-setting="settings.general.tabNames">
		{$_('settings.general.tabNames')}
	</span>
	<div class="setting-options">
		<SegmentedChoice
			label={$_('settings.general.tabNames')}
			value={app.tabNames}
			choices={TAB_NAMES_CHOICES.map((id) => ({
				id,
				label: $_(`settings.general.tabNamesName.${id}`),
			}))}
			onpick={(id) => (app.tabNames = id)}
		/>
	</div>
</div>
<p class="sec-note row-note">{$_('settings.general.tabNamesNote')}</p>

<div class="setting-row">
	<span class="setting-label" data-setting="settings.general.playMenu">
		{$_('settings.general.playMenu')}
	</span>
	<div class="setting-options">
		<SegmentedChoice
			label={$_('settings.general.playMenu')}
			value={app.playMenu}
			choices={PLAY_MENU_CHOICES.map((id) => ({
				id,
				label: $_(`settings.general.playMenuName.${id}`),
			}))}
			onpick={(id) => (app.playMenu = id)}
		/>
	</div>
</div>
<p class="sec-note row-note">{$_('settings.general.playMenuNote')}</p>

<style>
	/* rows use the global .setting-row / .setting-label / .setting-options (components.css) */
	.row-note {
		margin-top: var(--space-1-5);
	}
</style>
