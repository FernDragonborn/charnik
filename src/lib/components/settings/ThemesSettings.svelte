<script lang="ts">
	// Settings ▸ Themes — author custom colour themes without a rebuild. Each theme is a token-override
	// object; editing writes it LIVE (the layout injector mirrors `app.customThemes` into a
	// `[data-theme=id]` style element), and PERSISTS as one JSON file per theme under `themes/` in the
	// data dir (via the Storage seam), so a theme is a portable file you can share / hand-edit — like
	// the CSV content packs. Built-in dark/light are read-only bases you clone from; the bundled
	// Dracula/Catppuccin presets are worked examples you can add.
	import { downloadFile } from '#lib/util/download-file.ts';
	import { BUNDLED_THEMES } from '#lib/styles/presetThemes.ts';
	import { familyOf } from '#lib/styles/theme-families.ts';
	import Icon from '../Icon.svelte';
	import ThemePicker from './ThemePicker.svelte';
	import ConfirmDialog from '../ConfirmDialog.svelte';
	import { sayIfFails, toast } from '#lib/toast/toast.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { themeOnScreen } from '#lib/stores/theme-on-screen.svelte.ts';
	import { themeKindOf } from '#lib/styles/theme-choice.ts';
	import {
		THEMEABLE_TOKENS,
		snapshotBaseTokens,
		type CustomTheme,
		type ThemeableToken,
	} from '#lib/styles/customThemes.ts';
	import {
		writeThemeFile,
		removeThemeFile,
		serializeTheme,
		themeFromJson,
		uniqueThemeId,
	} from '#lib/styles/themeFiles.ts';
	import { getUserStorage } from '#lib/storage/provider.ts';

	type Mode = { view: 'list' } | { view: 'edit'; id: string };
	let mode = $state<Mode>({ view: 'list' });
	let fileInput = $state<HTMLInputElement | null>(null);

	const editing = $derived.by(() => {
		if (mode.view !== 'edit') return undefined;
		const id = mode.id;
		return app.customThemes.find((t) => t.id === id);
	});

	// the colour tokens get a native picker; overlay/shadow are free-form (rgb / multi-value) → text only
	const isColorToken = (t: ThemeableToken) => t.startsWith('color-');
	const isHex6 = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v.trim());
	const takenIds = () => app.customThemes.map((t) => t.id);

	// --- persistence (one JSON file per theme, via the Storage seam) ----------------------------
	const persist = (theme: CustomTheme) =>
		sayIfFails($_('settings.themes.saveFailed'), writeThemeFile(getUserStorage(), theme));
	// edits (typing a hex) debounce their file write; the live preview is instant regardless. One
	// timer PER theme: a shared one would let an edit to a second theme cancel the first one's
	// save.
	const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
	function scheduleSave(id: string) {
		clearTimeout(saveTimers.get(id));
		saveTimers.set(
			id,
			setTimeout(() => {
				saveTimers.delete(id);
				const t = app.customThemes.find((x) => x.id === id);
				if (t) persist(t);
			}, 400),
		);
	}

	function addTheme(theme: CustomTheme, { activate: act = false, edit = false } = {}) {
		app.customThemes = [...app.customThemes, theme];
		persist(theme);
		if (act) themeOnScreen.activate(theme.id);
		if (edit) mode = { view: 'edit', id: theme.id };
	}

	/** Clone any base theme (built-in dark/light OR a bundled palette) into a new editable copy. Reads
	 *  the base's live token values via the injected `[data-theme]` rule, so the copy is self-contained. */
	function cloneTheme(base: string, baseName: string) {
		const name = $_('settings.themes.copyName', { values: { name: baseName } });
		const theme: CustomTheme = {
			id: uniqueThemeId(name, takenIds()),
			name,
			kind: themeKindOf(base, app.customThemes),
			tokens: snapshotBaseTokens(base),
		};
		addTheme(theme, { activate: true, edit: true }); // activate so the editor previews live
	}

	function duplicate(src: CustomTheme) {
		const name = $_('settings.themes.copyName', { values: { name: src.name } });
		addTheme(
			{
				id: uniqueThemeId(name, takenIds()),
				name,
				kind: themeKindOf(src.id, app.customThemes),
				tokens: { ...src.tokens },
			},
			{ edit: true },
		);
	}

	/** The theme asking to be deleted: a theme is a file the user wrote, so it goes only on a yes. */
	let deleting = $state<{ id: string; name: string } | null>(null);

	/** The shipped palettes the user deleted. A deleted one stays deleted across launches (seeding
	 *  skips an id it seeded once), so this is the only way back. */
	const deletedBundled = $derived(
		BUNDLED_THEMES.filter((bundled) => !app.customThemes.some((t) => t.id === bundled.id)),
	);

	function remove(id: string) {
		app.customThemes = app.customThemes.filter((t) => t.id !== id);
		sayIfFails($_('settings.themes.saveFailed'), removeThemeFile(getUserStorage(), id));
		themeOnScreen.forget(id); // don't leave <html> pointing at a deleted theme
		if (mode.view === 'edit' && mode.id === id) mode = { view: 'list' };
	}

	/** Patch one field of a custom theme (name or a token value) immutably, so the store change is
	 *  reactive (live preview), then debounce-save the file. */
	function patch(id: string, fn: (t: CustomTheme) => CustomTheme) {
		app.customThemes = app.customThemes.map((t) => (t.id === id ? fn(t) : t));
		scheduleSave(id);
	}
	const setName = (id: string, name: string) => patch(id, (t) => ({ ...t, name }));
	const setFamily = (id: string, family: string) => patch(id, (t) => ({ ...t, family }));
	const setToken = (id: string, token: ThemeableToken, value: string) =>
		patch(id, (t) => ({ ...t, tokens: { ...t.tokens, [token]: value } }));

	// --- export / import as a standalone .json file (sharing) -----------------------------------
	function exportTheme(theme: CustomTheme) {
		downloadFile(`${theme.id}.json`, serializeTheme(theme));
	}
	async function onImportFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = ''; // allow re-picking the same file
		if (!file) return;
		let raw: unknown;
		try {
			raw = JSON.parse(await file.text());
		} catch {
			toast($_('settings.notice.themeNotReadable'), {
				description: $_('settings.notice.themeNotReadableBody'),
			});
			return;
		}
		const theme = themeFromJson(raw, file.name.replace(/\.json$/, ''), takenIds());
		if (!theme) {
			toast($_('settings.notice.themeNothingToTheme'), {
				description: $_('settings.notice.themeNothingToThemeBody'),
			});
			return;
		}
		addTheme(theme, { activate: true });
		toast($_('settings.notice.themeImported', { values: { name: theme.name } }));
	}

	const activate = (id: string) => themeOnScreen.activate(id);
	// the TOKEN's own name, deliberately untranslated: it is the key the user writes in their theme
	// JSON, so a translated label would name something they cannot find in the file they hand-edit
	const label = (token: ThemeableToken) => token.replace(/^color-/, '').replace(/-/g, ' ');
</script>

<section class="sec-head">
	<h2 data-setting="settings.themes.title">{$_('settings.themes.title')}</h2>
	<p class="sec-note">{$_('settings.themes.blurb')}</p>
</section>

{#if mode.view === 'list'}
	<ThemePicker
		onclone={cloneTheme}
		onedit={(theme) => (mode = { view: 'edit', id: theme.id })}
		onduplicate={duplicate}
		onexport={exportTheme}
		ondelete={(theme) => (deleting = { id: theme.id, name: theme.name })}
	/>
	{#if deletedBundled.length}
		<!-- a shipped palette deleted is one press from back: a delete is not a one-way door -->
		<div class="themes-restore">
			{#each deletedBundled as t (t.id)}
				<button class="btn ghost" onclick={() => addTheme(structuredClone(t))}>
					<Icon name="plus" size={13} />
					{$_('settings.themes.restore', { values: { name: t.name } })}
				</button>
			{/each}
		</div>
	{/if}
	<div class="themes-toolbar">
		<button class="btn ghost" onclick={() => fileInput?.click()}>
			<Icon name="upload" size={13} />
			{$_('settings.themes.import')}
		</button>
		<input
			bind:this={fileInput}
			type="file"
			accept="application/json,.json"
			class="hidden-file"
			onchange={onImportFile}
		/>
	</div>
{:else if editing}
	<!-- editor -->
	<div class="editor-head">
		<button class="btn ghost" onclick={() => (mode = { view: 'list' })}>
			<Icon name="arrow-left" size={13} />
			{$_('settings.themes.back')}
		</button>
		<input
			class="text-field name-input"
			value={editing.name}
			oninput={(e) => setName(editing.id, e.currentTarget.value)}
			placeholder={$_('settings.themes.namePlaceholder')}
		/>
		<button
			class="btn primary"
			class:active={themeOnScreen.id === editing.id}
			onclick={() => activate(editing.id)}
		>
			{#if themeOnScreen.id === editing.id}<Icon name="check" size={13} />
				{$_('settings.themes.active')}{:else}{$_('settings.themes.activate')}{/if}
		</button>
	</div>

	<!-- a player's own pair is made here: two themes of one family stand on one row -->
	<label class="family-line">
		<span>{$_('settings.themes.family')}</span>
		<input
			class="text-field"
			value={editing.family ?? ''}
			placeholder={familyOf({ ...editing, family: '' })}
			oninput={(e) => setFamily(editing.id, e.currentTarget.value)}
		/>
		<small>{$_('settings.themes.familyHint')}</small>
	</label>

	<div class="token-grid">
		{#each THEMEABLE_TOKENS as token (token)}
			{@const value = editing.tokens[token] ?? ''}
			<div class="token-row">
				<span class="token-names">
					<span class="token-label eyebrow">{label(token)}</span>
					<span class="token-use" id="token-use-{token}">
						{$_(`settings.themes.tokenUse.${token}`)}
					</span>
				</span>
				{#if isColorToken(token) && isHex6(value)}
					<input
						class="color-input"
						type="color"
						value={value.trim()}
						oninput={(e) => setToken(editing.id, token, e.currentTarget.value)}
						aria-label={$_('settings.themes.tokenColorLabel', { values: { token: label(token) } })}
					/>
				{:else}
					<span class="swatch swatch-lg" style="background: {value || 'transparent'}"></span>
				{/if}
				<input
					class="text-field token-value"
					{value}
					oninput={(e) => setToken(editing.id, token, e.currentTarget.value)}
					aria-label={label(token)}
					aria-describedby="token-use-{token}"
				/>
			</div>
		{/each}
	</div>
{/if}

{#if deleting}
	{@const theme = deleting}
	<ConfirmDialog
		ask={$_('settings.themes.deleteAsk')}
		title={theme.name}
		message={$_('settings.themes.deleteMessage')}
		confirmLabel={$_('settings.themes.delete')}
		danger
		onConfirm={() => {
			remove(theme.id);
			deleting = null;
		}}
		onCancel={() => (deleting = null)}
	/>
{/if}

<style>
	.themes-restore {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-3);
	}
	.themes-toolbar {
		display: flex;
		margin-top: var(--space-4-25);
	}
	.hidden-file {
		display: none;
	}
	.swatch {
		width: var(--size-4-5);
		height: var(--size-4-5);
		border-radius: var(--radius-xs);
		border: var(--border-thin) solid var(--color-border-strong);
	}
	.swatch-lg {
		width: var(--size-7-5);
		height: var(--size-6-5);
		flex: none;
	}
	.editor-head {
		display: flex;
		align-items: center;
		gap: var(--space-2-5);
		margin-bottom: var(--space-4-25);
	}
	.name-input {
		flex: 1;
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-body);
		padding: var(--space-1-5) var(--space-2-5);
	}
	.family-line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1-5) var(--space-2-5);
		margin-bottom: var(--space-4-25);
		font-size: var(--font-size-sm);
	}
	.family-line small {
		color: var(--color-text-muted);
	}
	.btn.primary.active {
		background: var(--color-good);
		border-color: var(--color-good);
	}
	.token-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
		gap: var(--space-2) var(--space-4);
	}
	.token-row {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.token-names {
		display: flex;
		flex-direction: column;
		flex: 0 0 160px;
		min-width: 0;
	}
	.token-use {
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
	}
	.token-label {
		font-size: var(--font-size-micro);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.color-input {
		flex: none;
		width: var(--size-7-5);
		height: var(--size-6-5);
		padding: 0;
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-xs);
		background: transparent;
		cursor: pointer;
	}
	.token-value {
		flex: 1;
		min-width: 0;
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		padding: var(--space-1) var(--space-1-5);
	}
</style>
