<script lang="ts">
	import { offerWebUpdates } from '#lib/web/web-update.ts';
	import { primaryNav } from './primary-nav.ts';
	import { historyStepOf } from '#lib/actions/history-keys.ts';
	import { commandChord, onMac } from '#lib/util/key-chord.ts';
	import { cycleRegion } from '#lib/util/region-cycle.ts';
	import '#lib/styles/app.css';
	import { anchored } from '#lib/actions/anchored.ts';
	import { floatInBody } from '#lib/actions/floatInBody.ts';
	import { dismissOnEscape } from '#lib/actions/dismissOnEscape.ts';
	import { MediaQuery } from 'svelte/reactivity';
	import { NARROW_WINDOW_QUERY } from '#lib/config/narrow-window.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import favicon from '#lib/assets/favicon.svg';
	import { browser } from '$app/env';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { app } from '#lib/stores/app.svelte.ts';
	import { motion } from '#lib/stores/motion.svelte.ts';
	import { MOTION } from '#lib/util/motion.ts';
	import { textSizeOnScreen } from '#lib/util/text-size.ts';
	import { registerCustomThemes } from '#lib/styles/customThemes.ts';
	import { BUNDLED_THEMES } from '#lib/styles/presetThemes.ts';
	import { initThemes } from '#lib/styles/themeFiles.ts';
	import { THEME_KIND } from '#lib/styles/theme-choice.ts';
	import { loadDroppedLocales } from '#lib/i18n/dropped-locales.svelte.ts';
	import { themeOnScreen } from '#lib/stores/theme-on-screen.svelte.ts';
	import { ui } from '#lib/stores/ui.svelte.ts';
	import { dirFor, locale as i18nLocale, _ } from '#lib/i18n/index.ts';
	import CommandPalette from '#lib/components/CommandPalette.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LangSwitcher from '#lib/components/LangSwitcher.svelte';
	import ContentMetaModal from '#lib/components/ContentMetaModal.svelte';
	import HashDriftModal from '#lib/components/HashDriftModal.svelte';
	import { content, loadContentStore } from '#lib/content/store.svelte.ts';
	import { bindOpenCharacter, overrides } from '#lib/content/overrides.svelte.ts';
	import {
		characters,
		saveCharacterGuarded,
		startCharacterWatcher,
		stopCharacterWatcher,
	} from '#lib/character/store.svelte.ts';
	import CharacterConflictDialog from '#lib/components/CharacterConflictDialog.svelte';
	import {
		autoCheckAllowed,
		checkNow,
		restorePendingUpdates,
		updates,
	} from '#lib/content/remote/updates.svelte.ts';
	import { missingUnanswered, orphanedTranslations } from '#lib/content/packs.svelte.ts';
	import MissingContentModal from '#lib/components/MissingContentModal.svelte';
	import { loadPlugins } from '#lib/effects/plugin-store.svelte.ts';
	import {
		adoptDriftedFiles,
		autoAdoptDrift,
		fillMissingMeta,
		review,
		pendingMetaIssues,
		pendingDriftItems,
	} from '#lib/content/review.svelte.ts';
	import type { FilledMeta } from '#lib/content/meta.ts';
	import type { RestampFailure } from '#lib/content/restamp.ts';
	import { Toaster } from 'svelte-sonner';
	import { noticeAnchor } from '#lib/toast/notice-anchor.svelte.ts';
	import { toast, toastFailure } from '#lib/toast/toast.ts';
	import { takeFlash, takeReloadMark } from '#lib/stores/flash.ts';
	import { externalLinkToOpen, shouldCancelNavigation } from '#lib/util/links.ts';
	import { onMount, onDestroy } from 'svelte';
	import { keepFocusOnPage } from '#lib/actions/keepFocusOnPage.ts';
	import { scrollUnderToast } from '#lib/actions/scrollUnderToast.ts';
	import { watchInputModality } from '#lib/stores/input-modality.svelte.ts';
	import {
		detectPlatform,
		Platform,
		getUserStorage,
		resetUserStorage,
	} from '#lib/storage/provider.ts';
	import { isMobileOs } from '#lib/storage/platform.ts';

	import {
		applySavedDataDir,
		defaultDataDir,
		setDataDirOverride,
		openExternalUrl,
		onWindowCloseRequested,
	} from '#lib/storage/tauri.ts';
	import {
		RELOAD_INTENT,
		flushPendingWrites,
		holdCloseForPendingWrites,
		reloadApp,
		reloadIntentOf,
	} from '#lib/content/reload.ts';
	import { reloadContent } from '#lib/content/store.svelte.ts';
	import { startContentWatcher, stopContentWatcher } from '#lib/content/watcher.ts';
	import { loadRoster } from '#lib/character/store.svelte.ts';
	import {
		updater,
		checkForUpdate,
		installUpdate,
		simulateUpdateAvailable,
	} from '#lib/update/updater.svelte.ts';
	import { initDiag, captureGlobalErrors, logger } from '#lib/diag/logger.ts';
	import DiagnosticsModal from '#lib/components/DiagnosticsModal.svelte';
	import { table } from './table/table-view-model.svelte';
	import TableRequestDialog from './table/TableRequestDialog.svelte';

	let { children } = $props();

	/** The event a non-primary mouse button fires instead of `click`, and the button that opens a link
	 *  in a new window. */
	const AUX_CLICK = 'auxclick';
	const MIDDLE_BUTTON = 1;

	// The bug-report flow: the "Found a bug?" chip opens this instead of jumping straight to
	// GitHub, so the user has a diagnostics bundle to attach.
	let showDiagnostics = $state(false);

	// The refresh chip does a no-flash refresh: re-read content + roster from disk into their reactive
	// stores, so every view re-derives without a page reload. Nothing on screen moves when the disk
	// held nothing new, so it says that it ran.
	let refreshing = $state(false);
	let refreshChip = $state<HTMLButtonElement>();
	/** A narrow window keeps the bar to one row: everything but the search sits behind ⋯. */
	const narrowBar = new MediaQuery(NARROW_WINDOW_QUERY);
	let moreOpen = $state(false);
	let moreButton = $state<HTMLButtonElement>();
	const CHIP_NOTE = { refreshed: 'refresh.done', reloaded: 'refresh.reloaded' } as const;
	/** What the note under the chip says, as its catalog key, or null while it is down. It is said
	 *  at the control, where the eye already is, rather than as a toast across the screen. */
	let chipNote = $state<(typeof CHIP_NOTE)[keyof typeof CHIP_NOTE] | null>(null);
	const CHIP_NOTE_MS = 3000;
	async function softRefresh() {
		if (refreshing) return;
		refreshing = true;
		// a second refresh takes the note down first, so its coming back is seen
		chipNote = null;
		try {
			await reloadContent();
			await loadRoster();
			chipNote = CHIP_NOTE.refreshed;
		} catch (e) {
			toastFailure($_('app.actionFailed'), e);
		} finally {
			refreshing = false;
		}
	}
	$effect(() => {
		if (chipNote === null) return;
		const leaving = setTimeout(() => (chipNote = null), CHIP_NOTE_MS);
		return () => clearTimeout(leaving);
	});
	const isDesktop = browser && detectPlatform() === Platform.Desktop;
	/** Where typing goes: a field that takes text, not a checkbox or a button that happens to be an
	 *  input. */
	const takesText = (el: Element | null): el is HTMLElement =>
		el instanceof HTMLTextAreaElement ||
		(el instanceof HTMLInputElement &&
			!['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(
				el.type,
			)) ||
		(el instanceof HTMLElement && el.isContentEditable);
	/** Escape lets go of a text field — after everything else heard it: a field's own menu, or the
	 *  dialog it stands in, takes the press first (preventDefault) and the field keeps its caret. */
	function leaveFieldOnEscape(e: KeyboardEvent) {
		const field = document.activeElement;
		if (e.code !== 'Escape' || !takesText(field)) return;
		setTimeout(() => {
			if (!e.defaultPrevented && document.activeElement === field) field.blur();
		});
	}
	function onGlobalKey(e: KeyboardEvent) {
		leaveFieldOnEscape(e);
		if (cycleRegion(e)) return;
		const step = isDesktop && !e.defaultPrevented ? historyStepOf(e, onMac) : 0;
		if (step) {
			e.preventDefault();
			history.go(step);
			return;
		}
		const intent = reloadIntentOf(e, isDesktop);
		if (intent === RELOAD_INTENT.none) return;
		e.preventDefault();
		void (intent === RELOAD_INTENT.reload ? reloadApp() : softRefresh());
	}

	// the table is reached from the Roster; the bar names it only while this app holds a seat there
	const nav = $derived(primaryNav());

	const norm = (p: string) => p.replace(/\/$/, '') || '/';
	const isCurrent = (href: string) => norm(page.url.pathname) === norm(href);

	// Single source of truth for live switches: mirror the store onto <html>. No reload.
	$effect(() => {
		if (!browser) return;
		// register all themes BEFORE activating one, so `[data-theme=id]` has its rule ready. Bundled
		// themes are seeded into app.customThemes as files (see syncThemes), so this one list covers them.
		registerCustomThemes(app.customThemes);
		const el = document.documentElement;
		el.dataset.theme = themeOnScreen.id;
		el.lang = app.activeLocale;
		el.dir = dirFor(app.activeLocale);
	});

	// Reduce motion is one attribute on <html>, kept true to the setting and to the system.
	$effect(() => {
		if (browser)
			document.documentElement.dataset.motion = motion.reduced ? MOTION.reduced : MOTION.full;
	});

	// The text size is one attribute on <html>; the font-size tokens read it.
	$effect(() => {
		if (browser) document.documentElement.dataset.textSize = textSizeOnScreen(app.textSize);
	});

	// Keep svelte-i18n's active locale in sync with the store.
	$effect(() => {
		void i18nLocale.set(app.activeLocale);
	});

	// The open character's own rewrites, bound app-wide: "whose words are these" has one answer for
	// the whole app — the character that is open, or nobody's but the install's.
	$effect(() => {
		const character = characters.active;
		bindOpenCharacter(character, () => character && void saveCharacterGuarded(character));
	});

	/**
	 * A link OUT of the app opens in the OS browser, never in the app's own window.
	 *
	 * It is a control security.md states: content prose is rendered HTML from CSVs a stranger may
	 * have written: DOMPurify strips anything executable and correctly keeps `<a href>`, so one
	 * click on a spell description would replace the whole app with a remote page — in a window
	 * with no address bar, no back button and nothing to say what happened.
	 *
	 * ONE listener in the layout rather than a handler per renderer: this has to hold for every link
	 * the app ever shows — content prose, a translated UI string (a catalog is meant to be droppable),
	 * a dialog's "report a bug" — and a rule enforced at each call site is a rule with a hole in it.
	 * Capture phase, so it runs before SvelteKit's own router or any component handler. A middle
	 * click arrives as `auxclick`, not `click`, and its default is a NEW window on the remote page —
	 * so it is the same act and takes the same path; a right click is the context menu's.
	 *
	 * Desktop only: on the web the browser already owns this, tabs and address bar included.
	 */
	$effect(() => {
		if (!browser || detectPlatform() !== Platform.Desktop) return;
		const onClick = (event: MouseEvent): void => {
			if (event.type === AUX_CLICK && event.button !== MIDDLE_BUTTON) return;
			const anchor = (event.target as Element | null)?.closest?.('a[href]');
			if (!(anchor instanceof HTMLAnchorElement) || event.defaultPrevented) return;
			const { href } = anchor;
			if (!shouldCancelNavigation(href, location.origin)) return; // in-app: that is the router
			event.preventDefault();
			const target = externalLinkToOpen(href, location.origin);
			if (target === null) return; // cancelled, but not a scheme we hand to the OS either
			void openExternalUrl(target).catch((e: unknown) =>
				logger.warn('could not open link', { href, e }),
			);
		};
		document.addEventListener('click', onClick, true);
		document.addEventListener(AUX_CLICK, onClick, true);
		return () => {
			document.removeEventListener('click', onClick, true);
			document.removeEventListener(AUX_CLICK, onClick, true);
		};
	});

	/** A mobile OS may end a hidden app without a `pagehide`, so hiding it is the last moment to save. */
	function saveWhenHidden(): void {
		if (document.visibilityState === 'hidden') void flushPendingWrites();
	}

	// Content loads once at startup so the review of file headers surfaces app-wide. On desktop the
	// FIRST launch starts in the proposed folder without asking, and the Roster says where it is; a
	// saved custom folder is re-granted fs-scope each start. Web/headless just load. Cached — a
	// no-op if a page already loaded it.
	let stopErrorCapture: (() => void) | null = null;
	let stopPublishingToTable: (() => void) | null = null;
	let stopHoldingClose: (() => void) | null = null;
	onMount(async () => {
		void initDiag(); // wire the desktop file sink (no-op on web); ring buffer works immediately
		stopErrorCapture = captureGlobalErrors(); // route uncaught errors/rejections into the logger
		logger.info('app started', { version: __APP_VERSION__, platform: detectPlatform() });
		const flash = takeFlash(); // a success note stashed before a reload (e.g. data-folder move)
		// the reload is asked about either way, so its mark never outlives the page it was for; a
		// reload that came with its own message has said what happened
		const reloaded = takeReloadMark();
		if (flash) toast.success(flash);
		else if (reloaded) chipNote = CHIP_NOTE.reloaded;
		void checkForUpdate(); // fire-and-forget; self-guards to desktop, never blocks the load
		void table.checkAvailable(); // asks the build, opens nothing
		stopPublishingToTable = table.publishing.keepPublishing();
		// Dev preview of the update chip: `?dev-update` in the URL. No-op in production.
		if (import.meta.env.DEV && page.url.searchParams.has('dev-update')) simulateUpdateAvailable();
		if (detectPlatform() !== Platform.Desktop) {
			void loadContentStore();
			void syncThemes(); // web: IndexedDB storage is always ready
			void loadDroppedLocales(getUserStorage());
			// the offline shell's next deploy, offered once it is in (`web-update.ts`); `ready` waits
			// for a worker the hook registered, and in dev, where none is, it simply never answers
			if ('serviceWorker' in navigator) void navigator.serviceWorker.ready.then(offerWebUpdates);
			// unasked, a browser may evict the IndexedDB the characters live in to free space; a refusal
			// changes nothing the page can do, so it is logged rather than said
			navigator.storage
				?.persist?.()
				.then((kept) => logger.info('storage: persistence', { kept }))
				.catch((e: unknown) => logger.warn('storage: persistence refused', { error: String(e) }));
			void overrides.load(getUserStorage()); // the descriptions the player rewrote for everyone
			return;
		}
		// a debounced autosave still waiting when the window closes lands before it goes
		void onWindowCloseRequested(holdCloseForPendingWrites).then(
			(stop) => (stopHoldingClose = stop),
		);

		const saved = await applySavedDataDir(); // Rust re-grants the custom folder from its own pointer
		if (saved) {
			await loadContentStore();
			startContentWatcher(); // live-refresh when a CSV is edited on disk
			startCharacterWatcher(); // and ask, when the open character's file is written by someone else
			// a page that loaded again picks up the table the app still holds; after content, because
			// a player's seat tells the table the open character's sheet again
			void table.resume();
			void loadPlugins(); // desktop-only L3 discovery; consented+enabled plugins wake up
			void syncThemes(); // load user themes from the data dir now it's granted
			void loadDroppedLocales(getUserStorage());
			void overrides.load(getUserStorage());
			// Content-pack updates. First put back what the last check already found — that costs
			// nothing and needs no permission, it is a conclusion we reached, not a new request.
			// Then check, which self-gates on the user's update mode + the once-a-day throttle.
			// Both fire-and-forget, AFTER content is up (the impact preview reads the graph), and
			// neither ever APPLIES anything — that stays a click in Settings.
			void restorePendingUpdates().then(() => {
				if (autoCheckAllowed()) return checkNow();
			});
		} else {
			const proposed = await defaultDataDir();
			// the line offers the folder to be opened and moved, and a mobile OS allows neither
			if (!isMobileOs()) app.dataFolderNotice = proposed;
			await adoptDataDir(proposed);
		}
	});
	onDestroy(() => {
		stopContentWatcher();
		stopCharacterWatcher();
		stopErrorCapture?.();
		stopPublishingToTable?.();
		stopHoldingClose?.();
	});

	/** Reconcile custom themes with the data dir (files are the source of truth; a first launch after
	 *  the localStorage-only version migrates the cache to files). Best-effort. */
	async function syncThemes() {
		if (!browser) return;
		try {
			const { themes, newlySeeded } = await initThemes(
				getUserStorage(),
				BUNDLED_THEMES,
				app.seededBundledIds,
				app.customThemes, // migrate any pre-files (localStorage-only) themes into files, once
			);
			app.customThemes = themes;
			if (newlySeeded.length) app.seededBundledIds = [...app.seededBundledIds, ...newlySeeded];
		} catch {
			/* keep the localStorage cache if the store isn't reachable */
		}
	}

	async function adoptDataDir(dir: string) {
		// the proposal, which Rust accepts unpicked (`security.md` ▸ the first-run proposal)
		await setDataDirOverride(dir);
		// the roster behind the modal already opened storage, on the default root it computed before
		// any pointer existed — reopen it on the folder just chosen, and read the roster from there
		resetUserStorage();
		await loadRoster();

		await loadContentStore();
		startContentWatcher();
		startCharacterWatcher();
		void loadPlugins();
		void syncThemes(); // data dir just chosen → load/seed themes there
		void loadDroppedLocales(getUserStorage());
		void overrides.load(getUserStorage());
	}
	// Drift is shown first (a quick date/hash confirm), then the metadata prompt.
	const driftItems = $derived(pendingDriftItems());
	const metaIssues = $derived(pendingMetaIssues());

	// Content-editing mode adopts a hand-edit instead of asking. Hung off the GRAPH rather than off
	// each load call site, so every path reaches it (startup, the first-run folder pick, a data-folder
	// change, the watcher) — it self-guards and finds nothing to do once the drift is stamped away.
	$effect(() => {
		if (content.graph) void autoAdoptDrift();
	});

	// Stays until dismissed: it names a folder, and it is the only time this is said.
	$effect(() => {
		if (orphanedTranslations.count === 0) return;
		toast.warning(
			$_('settings.packs.translationsOrphaned', { values: { ...orphanedTranslations } }),
			{
				duration: Infinity,
			},
		);
		orphanedTranslations.count = 0;
	});

	// The write-back the two review dialogs promise. Dismiss FIRST so the dialog closes on the
	// click rather than after the disk work, then report anything that would not write — a file the
	// app cannot fix is exactly what the user must hear about.
	function reportFailures(failures: RestampFailure[]): void {
		if (failures.length === 0) return;
		toast.error(
			$_('contentReview.writeFailed', {
				values: { files: failures.map((f) => f.file).join(', ') },
			}),
		);
	}
	async function adoptDrift(files: string[]): Promise<void> {
		review.driftDismissed = true;
		reportFailures(await adoptDriftedFiles(files));
	}
	async function fillMeta(fills: FilledMeta): Promise<void> {
		review.metaDismissed = true;
		reportFailures(await fillMissingMeta(fills));
	}

	function toggleTheme() {
		themeOnScreen.toggle();
	}
	// svelte-sonner only accepts light/dark/system: a custom theme is told by its kind
	const toasterTheme = $derived(themeOnScreen.kind);

	/** Content packs with an update waiting — the count the header chip shows. */
	const pendingPacks = $derived(Object.keys(updates.pending).length);

	// The update chip only exists once a newer build is found; it stays gold-lit until installed, shows
	// live % while downloading, and is inert (no re-trigger) mid-install.
	const updateBusy = $derived(updater.status === 'downloading' || updater.status === 'installing');
	const updateLabel = $derived.by(() => {
		if (updater.status === 'downloading') return `${updater.progress}%`;
		if (updater.status === 'installing') return '…';
		return $_('update.ready');
	});
	const updateTitle = $derived.by(() => {
		if (updater.status === 'error') return $_('update.error', { values: { error: updater.error } });
		if (updater.status === 'downloading')
			return $_('update.downloading', { values: { progress: updater.progress } });
		if (updater.status === 'installing') return $_('update.installing');
		return $_('update.tooltip', { values: { version: updater.version } });
	});
	// the phone's tucked top bar (PhonePlay) waits above the screen's edge at its own height, and is
	// drawn down from there; Tab into it opens it whole, so the keyboard reaches what the finger does
	let topbar = $state<HTMLElement>();
	let topbarHeight = $state(0);
	let topbarFocused = $state(false);
	const barTucked = $derived(ui.topbarTucked && !topbarFocused);
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<!-- a closing tab cannot wait for a write, but one started here may still land -->

<svelte:window onkeydown={onGlobalKey} onpagehide={() => void flushPendingWrites()} />

<a class="skip-link" href="#main">{$_('nav.skipToContent')}</a>

<header
	class="topbar"
	style:margin-block-start={barTucked ? `${ui.topbarPull - topbarHeight}px` : undefined}
	bind:this={topbar}
	bind:offsetHeight={topbarHeight}
	onfocusin={() => (topbarFocused = true)}
	onfocusout={(event) =>
		(topbarFocused =
			event.relatedTarget instanceof Node && !!topbar?.contains(event.relatedTarget))}
	data-region
>
	<a class="wordmark" href={resolve('')}>Char<span>nik</span></a>
	<nav class="nav" aria-label={$_('nav.primary')}>
		{#each nav as item (item.href)}
			<a
				href={item.href}
				aria-current={isCurrent(item.href) ? 'page' : undefined}
				aria-label={$_(item.key)}
			>
				<span class="nav-glyph"><Icon name={item.icon} /></span>
				<span class="nav-label">{$_(item.key)}</span>
			</a>
		{/each}
	</nav>
	<!-- the controls beside the navigation, said once: in the bar on a wide window, and behind ⋯ in a
	     narrow one, where the bar stays ONE row (internals/ui.md ▸ A narrow window's appbar) -->
	{#snippet feedbackButton()}
		<button
			type="button"
			class="feedback"
			onclick={() => (showDiagnostics = true)}
			use:provenance={$_('feedback.title')}
			aria-label={$_('feedback.link')}
		>
			<Icon name="bug" size={13} />
			<span class="control-label">{$_('feedback.link')}</span>
		</button>
	{/snippet}
	{#snippet searchButton()}
		<button
			type="button"
			class="chip search-chip"
			onclick={(event) => {
				// the palette gives the focus back to what held it, and WebKit focuses no pressed button
				event.currentTarget.focus();
				ui.commandPaletteOpen = true;
			}}
			use:provenance={$_('nav.openCommandPalette')}
			aria-label={$_('nav.openCommandPalette')}
		>
			<Icon name="search" size={13} />
			<span class="control-label">{onMac ? commandChord('K') : 'Ctrl K'}</span>
		</button>
	{/snippet}
	{#snippet barChips()}
		<LangSwitcher />
		<button
			type="button"
			class="chip"
			onclick={toggleTheme}
			use:provenance={$_('settings.theme')}
			aria-label={$_('settings.theme')}
		>
			<Icon name={themeOnScreen.kind === THEME_KIND.dark ? 'moon' : 'sun'} />
		</button>
		<button
			type="button"
			class="chip"
			bind:this={refreshChip}
			onclick={() => void softRefresh()}
			disabled={refreshing}
			use:provenance={chipNote
				? '' /* its note stands where the hint would open, and says more */
				: isDesktop
					? `${$_('refresh.title')} (F5)\n${$_('refresh.reload')} (${commandChord('R', { shift: true })})`
					: $_('refresh.title')}
			aria-label={isDesktop ? `${$_('refresh.title')} (F5)` : $_('refresh.title')}
		>
			<Icon name="rotate-cw" />
		</button>
		<!-- Content packs with an update waiting. "Check and notify" has to NOTIFY somewhere the
		     user actually is: the panel that knows about it lives three clicks deep in Settings, so
		     without this the mode would only work for someone who happens to open that tab. Rules
		     data, unlike an app build, is what a session runs on — hence its own chip rather than a
		     shared one. -->
		{#if pendingPacks > 0}
			<a
				class="chip chip-packs"
				href={resolve('settings?tab=sources')}
				use:provenance={$_('settings.packs.chipTitle', { values: { count: pendingPacks } })}
				aria-label={$_('settings.packs.chipTitle', { values: { count: pendingPacks } })}
			>
				<Icon name="download" size={13} />
				{$_('settings.packs.chip')}
			</a>
		{/if}
		{#if updater.status !== 'idle'}
			<button
				type="button"
				class="chip chip-update"
				class:is-busy={updateBusy}
				onclick={() => void installUpdate()}
				disabled={updateBusy}
				use:provenance={updateTitle}
				aria-label={updateTitle}
			>
				<Icon name="download" size={13} />
				{updateLabel}
			</button>
		{/if}
	{/snippet}
	{#if narrowBar.current}
		<div class="chips">
			{@render searchButton()}
			<button
				type="button"
				class="chip"
				bind:this={moreButton}
				aria-expanded={moreOpen}
				aria-label={$_('nav.more')}
				use:provenance={$_('nav.more')}
				onclick={() => (moreOpen = !moreOpen)}
			>
				<Icon name="ellipsis" />
			</button>
		</div>
		{#if moreOpen && moreButton}
			<div
				class="topbar-more"
				role="dialog"
				aria-label={$_('nav.more')}
				use:floatInBody
				use:anchored={{ anchor: moreButton, onclose: () => (moreOpen = false) }}
				use:dismissOnEscape={() => {
					moreOpen = false;
					moreButton?.focus();
				}}
			>
				{@render feedbackButton()}
				<div class="chips">{@render barChips()}</div>
			</div>
		{/if}
	{:else}
		{@render feedbackButton()}
		<div class="chips">
			{@render barChips()}
			{@render searchButton()}
		</div>
	{/if}
</header>

<!-- Translate + the compendium editor (3-column views) need the full viewport width; other routes stay
     centred to 1040px. A view flips `ui.fullBleed` while it needs the width. -->
<svelte:document
	onvisibilitychange={saveWhenHidden}
	{@attach () => keepFocusOnPage()}
	{@attach () => watchInputModality()}
	{@attach () => scrollUnderToast()}
/>

<main
	id="main"
	tabindex="-1"
	class:full-bleed={page.url.pathname.startsWith(resolve(`translate`)) || ui.fullBleed}
>
	{@render children()}
</main>

<CommandPalette />

<CharacterConflictDialog />

<!-- What a GM asks arrives over whatever screen the player is on, and waits for their answer. -->
<TableRequestDialog />

{#if showDiagnostics}
	<DiagnosticsModal onDismiss={() => (showDiagnostics = false)} />
{/if}

<!-- The rules themselves are missing — asked BEFORE the content-review prompts, since those review
     content this install doesn't have. -->
{#if missingUnanswered().length > 0}
	<MissingContentModal />
{/if}

<!-- Startup review of file headers: drift first, then missing-metadata. Confirm writes the header
     back; Skip defers to the next launch; "Don't ask again" is content-editing mode — a persisted
     setting, reachable again in Settings ▸ Content health, not a one-way door. Shipped SRD carries
     full metadata, so a clean install shows neither. -->
{#if driftItems.length}
	<HashDriftModal
		items={driftItems}
		onUpdate={(files) => void adoptDrift(files)}
		onSkip={() => (review.driftDismissed = true)}
		onNeverAsk={() => (app.contentEditingMode = true)}
	/>
{:else if metaIssues.length}
	<ContentMetaModal
		issues={metaIssues}
		onFillAndSave={(fills) => void fillMeta(fills)}
		onSkip={() => (review.metaDismissed = true)}
		onNeverAsk={() => (app.contentEditingMode = true)}
	/>
{/if}

<!-- the live region is there before its words are, or a screen reader never hears them -->
<div role="status">
	{#if chipNote && refreshChip}
		<div
			class="provenance-popover is-open refreshed-note"
			use:anchored={{ anchor: refreshChip, onclose: () => (chipNote = null) }}
		>
			<Icon name="check" size={13} /><span>{$_(chipNote)}</span>
		</div>
	{/if}
</div>

<!-- in a narrow window the top is the hit points: a notice takes the log's strip over the tab bar
     instead — unless a pane holds the notices at its head (`anchorNotices`) -->
<Toaster
	position={narrowBar.current && !noticeAnchor.held ? 'bottom-center' : 'top-center'}
	mobileOffset={{ bottom: 'var(--space-8)' }}
	theme={toasterTheme}
	richColors
	closeButton
	toastOptions={{ duration: 6000 }}
	swipeDirections={['left', 'right']}
/>

<style>
	.provenance-popover.refreshed-note {
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
		white-space: nowrap;
	}
	.refreshed-note :global(svg) {
		color: var(--color-success);
	}
	.topbar {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		padding: var(--space-3) var(--space-5);
		border-bottom: var(--border-thin) solid var(--color-border);
		background: var(--color-surface);
	}
	.wordmark {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-lg);
		letter-spacing: -0.01em;
		text-decoration: none;
		color: var(--color-text);
	}
	.wordmark span {
		color: var(--color-accent);
	}
	/* the bar never pushes the page sideways: at a larger text size the navigation slides instead */
	.nav {
		display: flex;
		gap: var(--space-3);
		min-width: 0;
		overflow-x: auto;
		font-family: var(--font-display);
		font-size: var(--font-size-sm);
	}
	.nav a {
		white-space: nowrap;
		text-decoration: none;
		color: var(--color-text-muted);
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-sm);
	}
	.nav a[aria-current='page'] {
		color: var(--color-text);
		background: var(--color-surface-2);
	}
	.nav-glyph {
		display: none;
	}
	/* a finger on the header: the four glyph links and the chips beside them are 27px wide on
	   their own */
	@media (--finger) {
		.nav a,
		.chip {
			min-inline-size: var(--size-8);
			min-block-size: var(--size-8);
			display: inline-flex;
			align-items: center;
			justify-content: center;
		}
	}
	@media (max-width: 440px) {
		.nav {
			gap: var(--space-0);
		}
		.nav a {
			padding-inline: var(--space-1-5);
		}
		.nav-glyph {
			display: flex;
		}
		.nav-label {
			display: none;
		}
	}
	.feedback {
		margin-inline-start: auto;
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-sm);
		white-space: nowrap;
		text-decoration: none;
		cursor: pointer;
		background: transparent;
		color: var(--color-accent-bright);
		border: var(--border-thin) solid var(--color-accent);
		border-radius: var(--radius-sm);
		padding: var(--space-1) var(--space-2);
	}
	.feedback:hover {
		background: var(--color-accent-soft, var(--color-surface-2));
	}
	.chips {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	/* the chip buttons use the shared global .chip (styles/components.css) */
	/* The one gold-lit chip: absent until a release is found, so its arrival draws the eye. Selector
	   also matches :hover to keep the gold instead of reverting to the base .chip:hover grey. */
	.chip-update,
	.chip-update:hover {
		color: var(--color-resource);
		border-color: var(--color-resource);
		background: var(--color-resource-soft);
		font-weight: 600;
	}
	.chip-update.is-busy {
		cursor: default;
		opacity: 0.85;
	}
	/* Content-pack updates: accent, not the app-update gold — new RULES and a new BUILD are different
	   errands, and two chips in the same colour would read as one thing shown twice. */
	.chip-packs,
	.chip-packs:hover {
		color: var(--color-accent-bright);
		border-color: var(--color-accent);
		background: var(--color-accent-soft);
		text-decoration: none;
	}
	/* search chip = the Ctrl+K hint as a clickable button (magnifier + label) that opens the
	   palette */
	.search-chip {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
	}
	/* :global — the svg belongs to Icon.svelte, so a scoped selector can't reach it */
	.search-chip :global(svg) {
		opacity: 0.85;
	}
	main {
		outline: none;
		/* main is the scroll region; body fills the viewport and never scrolls itself, so
		   full-height pages (compendium) size to the available space with no stray body
		   scrollbar. main spans the FULL width (scrollbar at the viewport edge — no dead side
		   zones); the content is centred to 1040px via auto inline padding, not a max-width on
		   the scroll container. */
		flex: 1;
		min-height: 0;
		overflow: auto;
		/* a page growing past the window keeps its width: the scrollbar's place is there already */
		scrollbar-gutter: stable;
		padding-block: var(--space-5);
		padding-inline: max(var(--space-5), calc((100% - 1040px) / 2));
	}
	/* a page that is the window's height scrolls in its own panes, and there the kept place would be a
	   dead strip along the edge */
	main.full-bleed,
	main:has(
		> :global(.phone-play),
		> :global(.column-play),
		> :global(.wide-play),
		> :global(.fills-window)
	) {
		scrollbar-gutter: auto;
	}
	/* a play screen that is the window's height ends at its bottom edge, its last bar under the thumb */
	main:has(> :global(.phone-play), > :global(.column-play), > :global(.build-page)) {
		padding-block-end: 0;
	}
	/* the wide play screen scrolls inside its own body, beside a rail that stays */
	main:has(> :global(.wide-play)) {
		overflow: hidden;
		padding: 0;
	}
	/* the phone's play screen is edge to edge: its head and bars span the width, and the tab's own
	   content keeps a small gutter of its own */
	main:has(> :global(.phone-play)) {
		padding: 0;
	}
	/* full-bleed routes (translate): use the whole width, keep only a small edge gutter */
	main.full-bleed {
		padding-inline: var(--space-5);
	}
	/* A narrow window — a phone, or a desktop window dragged small. The topbar is the one piece of
	   chrome that cannot shrink on its own: its five groups side by side are twice a phone's
	   width, which would scroll the whole DOCUMENT sideways on every route. So the nav scrolls
	   inside its own row, the search collapses to its icon and the rest waits behind ⋯. The bug
	   chip is the ONLY way into the diagnostics bundle: it may move there, never disappear. The
	   threshold is NARROW_WINDOW_QUERY's, as --narrow-window. */
	@media (--narrow-window) {
		/* ONE row, as the narrow desktop mock draws it: the navigation slides sideways if it must, and
		   every control but the search waits behind ⋯ */
		.topbar {
			gap: var(--space-2);
			padding: var(--space-1-5) var(--space-3);
		}
		.nav {
			flex: 1;
			min-width: 0;
			overflow-x: auto;
		}
		/* the primary control on a phone, and a finger is not a mouse pointer */
		.nav a {
			padding-block: var(--space-2);
		}
		.chips {
			flex-wrap: wrap;
			justify-content: flex-end;
		}
		.control-label {
			display: none;
		}
		/* with the label gone a 13px glyph is the whole button, which is under any usable tap target */
		.feedback,
		.search-chip {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			min-width: var(--size-8);
			min-height: var(--size-8);
		}
		main,
		main.full-bleed {
			padding-inline: var(--space-3);
		}
	}
	/* what ⋯ opens in a narrow window: the bar's own controls, one under another */
	.topbar-more {
		position: fixed;
		z-index: 61;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
		padding: var(--space-2-5);
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-md);
		box-shadow: var(--shadow-2);
	}
	.topbar-more .chips {
		flex-wrap: wrap;
	}
	/* the menu has the room the bar did not: a control says its name again */
	.topbar-more .control-label {
		display: inline;
	}
	.topbar-more .feedback {
		gap: var(--space-1-5);
		padding-inline: var(--space-2-5);
	}
	:global(body) {
		height: 100vh;
		height: 100dvh;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	/* sonner forces every collapsed background toast to `height: var(--front-toast-height)`, which
	   is invisible for ITS toasts because it also fades their content out — but only for
	   `data-styled='true'`, and a custom-component toast is styled='false'. Ours size to their
	   content (the roll card is max-content), so a taller one behind the front one would spill out
	   of the forced height and clip. Same mechanism, extended to the toasts the library left out:
	   the geometry stays, the content goes. `data-expanded='false'` keeps hover-expand — the one
	   state where a background toast is MEANT to be seen at its own size — and pointer-events
	   follow the pixels, so an invisible card is not a click target. */

	:global([data-sonner-toast][data-expanded='false'][data-front='false'][data-styled='false'])
		> :global(*) {
		opacity: 0;
	}
	:global([data-sonner-toast][data-expanded='false'][data-front='false'][data-styled='false']) {
		pointer-events: none;
	}
</style>
