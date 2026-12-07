<script lang="ts">
	// Translate mode — a compendium sub-mode: pick an entry, see the SOURCE-locale article (read-only
	// WikiDetail, exactly as the compendium renders it) on the left, edit the TARGET-locale prose on
	// the right (the SAME WikiDetail in `editable` mode, so a layout change hits both panes). FROM/TO
	// locales are chosen freely via two dropdowns above the panes + persisted across re-entries. Saves
	// write the localized columns into the row's own CSV + re-stamp its hash (see content/translate.ts).
	// Reuses EntryList + WikiDetail + the shared list helpers — only the shell is new.
	import { foldForSearch } from '#lib/util/search-fold.ts';
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import { onDestroy, onMount, untrack } from 'svelte';
	import { KeyedDebounce } from '#lib/util/keyed-debounce.ts';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { sayIfFails, toast } from '#lib/toast/toast.ts';
	import { content, loadContentStore, reloadContent } from '#lib/content/store.svelte.ts';
	import { detectPlatform, getUserStorage, Platform } from '#lib/storage/provider.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { submitOnEnter } from '#lib/actions/submitOnEnter.ts';
	import { hasProse, type ContentType } from '#lib/content/schemas.ts';
	import { buildDetail, editionLabel } from '#lib/content/detail.ts';
	import { entryMeta, type Entry } from '#lib/content/entry-list.ts';
	import { groupingsFor, groupRows, byDisplayName } from '#lib/content/grouping.ts';
	import { saveTranslation, saveLocStatus, locStatus } from '#lib/content/translate.ts';
	import { LOC_STATUS, LOC_STATUS_ORDER, type LocStatus } from '#lib/content/schemas.ts';
	import { rowName, type LoadedRow } from '#lib/content/loader.ts';
	import EntryList from '#lib/components/EntryList.svelte';
	import WikiDetail from '#lib/components/WikiDetail.svelte';
	import LanguagePicker from '#lib/components/LanguagePicker.svelte';
	import Loading from '#lib/components/Loading.svelte';
	import type { WikiEditDraft } from '#lib/components/wikiEdit.ts';
	import { writeDraft, readDraft, deleteDraft, type DraftTarget } from '#lib/drafts/store.ts';
	import { app, inActiveEdition } from '#lib/stores/app.svelte.ts';
	import { isReadOnlyContent } from '#lib/config/demo.ts';
	import { errText } from '#lib/util/format.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { installedLocales } from '#lib/i18n/dropped-locales.svelte.ts';

	// A demo build is read-only for content: browse + preview edits, but saving is blocked (the
	// shipped SRD isn't writable in the hosted demo). Not a bare platform gate — the real web build
	// writes; only a demo flag (never desktop) opts out.
	const demo = isReadOnlyContent();
	// the guide describes files on a disk and a desktop tool; a browser has neither, and says so first
	const canShareFiles = detectPlatform() === Platform.Desktop;

	// persisted translate settings — the FROM/TO locales + type are restored when you re-enter the view.
	const TSTATE_KEY = 'charnik:translate';
	function loadTState(): { sourceLocale?: string; targetLocale?: string; selectedType?: string } {
		if (typeof localStorage === 'undefined') return {};
		try {
			return JSON.parse(localStorage.getItem(TSTATE_KEY) ?? '{}');
		} catch {
			return {};
		}
	}
	const savedT = loadTState();

	const graph = $derived(content.graph);
	// FROM (source) and TO (target) locales are freely chosen via the two dropdowns above the panes.
	let sourceLocale = $state(savedT.sourceLocale ?? 'en');
	const locales = $derived(graph?.locales ?? ['en']);
	/** Into what, the first time: the reader's own language, unless that is what is read from — then
	 *  the first other language the content has. No language is named here: they are discovered. */
	const firstTarget = (): string =>
		[app.activeLocale, ...locales, ...installedLocales.map((locale) => locale.id)].find(
			(locale) => locale !== sourceLocale,
		) ?? sourceLocale;
	let targetLocale = $state(savedT.targetLocale ?? firstTarget());
	// PROSE, not "article": a resource pool's name and a spend-option's label are shown on the sheet
	// and were untranslatable purely because neither type is browsable
	const types = $derived(graph ? [...graph.byType.keys()].filter(hasProse).sort() : []);
	let selectedType = $state<ContentType>((savedT.selectedType as ContentType) ?? 'spell');
	let query = $state('');
	let selected = $state<LoadedRow | null>(null);
	let saving = $state(false);

	onMount(async () => {
		await loadContentStore();
		if (!types.includes(selectedType)) selectedType = types[0] ?? selectedType;
		resumeFromParams();
	});

	// persist the FROM/TO locales + type so re-entering the view restores them
	$effect(() => {
		const snapshot = { sourceLocale, targetLocale, selectedType };
		if (typeof localStorage === 'undefined') return;
		try {
			localStorage.setItem(TSTATE_KEY, JSON.stringify(snapshot));
		} catch {
			/* private mode / quota — settings just won't persist */
		}
	});

	// Resume a draft: /translate?type=&source=&id=&locale= (from the compendium Drafts list) preselects
	// that row + switches the target locale, so the reset effect prefills + restores its cached draft.
	function resumeFromParams() {
		const p = page.url.searchParams;
		const type = p.get('type');
		const source = p.get('source');
		const id = p.get('id');
		const locale = p.get('locale');
		if (!type || !source || !id || !content.graph) return;
		if (hasProse(type as ContentType)) selectedType = type as ContentType;
		if (locale) targetLocale = locale;
		selected = content.graph.get(`${type}:${source}:${id}`) ?? selected;
	}

	const inEdition = (r: LoadedRow) => inActiveEdition(r.systems);

	const pool = $derived(graph ? graph.list(selectedType).filter(inEdition) : []);
	// this pane always shows the SOURCE-language name, so it sorts on `name_en` rather than a locale
	const sourceName = (r: LoadedRow) => rowName(r);
	const rows = $derived.by(() => {
		const q = foldForSearch(query.trim());
		return (q ? pool.filter((r) => foldForSearch(sourceName(r)).includes(q)) : [...pool]).sort(
			byDisplayName(sourceName),
		);
	});
	const groupBy = $derived(groupingsFor(selectedType)[0]?.key ?? '');
	const groups = $derived(
		groupRows(rows.slice(0, 500), groupBy, { type: selectedType, t: $_ }).map((g) => ({
			label: g.label,
			entries: g.rows.map((r): Entry<LoadedRow> => ({
				id: r.effectiveId,
				name: rowName(r),
				meta: entryMeta(r, $_),
				edition: editionLabel(r.systems),
				row: r,
			})),
		})),
	);
	// how many of the active pool are REVIEWED into the target locale (drives the header count)
	const reviewedCount = $derived(
		pool.filter((r) => locStatus(r.data, r.sourceLang, targetLocale) === LOC_STATUS.reviewed)
			.length,
	);

	// the two rendered models: English source (read-only) + target (editable draft binds to prose)
	const sourceDetail = $derived(
		selected ? buildDetail(selected, selectedType, { locale: sourceLocale, graph }) : null,
	);

	const targetDetail = $derived(
		selected ? buildDetail(selected, selectedType, { locale: targetLocale, graph }) : null,
	);

	// draft = the raw target-locale prose of the selected row; reset whenever the row or locale changes.
	// `baseline` is the draft as LOADED (from the row, or a restored cache) — the auto-save writes only
	// when the draft diverges from it, so merely VIEWING an entry never spawns a draft file.
	let draft = $state<WikiEditDraft>({ name: '', text: '' });
	let baseline = $state('');

	const translateTarget = (r: LoadedRow, loc: string): DraftTarget => ({
		kind: 'translate',
		type: r.type,
		source: r.source,
		id: r.id,
		locale: loc,
	});

	$effect(() => {
		const r = selected;
		const loc = targetLocale;
		untrack(() => {
			const fromRow: WikiEditDraft = r
				? {
						name: String(r.data[`name_${loc}`] ?? ''),
						text: String(r.data[`text_${loc}`] ?? ''),
						material: String(r.data[`material_${loc}`] ?? ''),
						higher_level: String(r.data[`higher_level_${loc}`] ?? ''),
						instance_name: String(r.data[`instance_name_${loc}`] ?? ''),
					}
				: { name: '', text: '' };
			draft = fromRow;
			baseline = JSON.stringify(fromRow);
		});
		// then, async, restore a cached draft if one exists for this exact target (unless read-only)
		if (r && !demo) {
			const restoring = readDraft<Partial<WikiEditDraft>>(
				getUserStorage(),
				translateTarget(r, loc),
			).then((env) => {
				if (!env || selected !== r || targetLocale !== loc) return; // selection moved on; ignore
				const d = env.data;
				const restored: WikiEditDraft = {
					name: String(d.name ?? ''),
					text: String(d.text ?? ''),
					material: String(d.material ?? ''),
					higher_level: String(d.higher_level ?? ''),
					instance_name: String(d.instance_name ?? ''),
				};
				draft = restored;
				baseline = JSON.stringify(restored); // a restored draft is the new clean baseline
			});
			sayIfFails($_('app.actionFailed'), restoring);
		}
	});

	// auto-save the draft to disk (debounced) whenever it diverges from the loaded baseline. The
	// write waiting belongs to the row and language it was typed in: moving to another one writes it
	// at once rather than dropping it with the timer (audit-oct-27 U8).
	const drafts = new KeyedDebounce(600);
	$effect(() => {
		const current = JSON.stringify(draft);
		const r = selected;
		const loc = targetLocale;
		const target = r ? `${r.effectiveId}|${loc}` : '';
		if (demo || !r || current === baseline) {
			drafts.settle(target);
			return;
		}
		const snapshot: WikiEditDraft = { ...draft };
		drafts.schedule(target, () =>
			sayIfFails(
				$_('homebrewForm.draftNotSaved'),
				writeDraft(getUserStorage(), translateTarget(r, loc), snapshot),
			),
		);
	});
	onDestroy(() => drafts.flush());

	async function save() {
		if (!selected || saving) return;
		if (demo) {
			toast($_('demo.readonly'));
			return;
		}
		saving = true;
		try {
			const target = translateTarget(selected, targetLocale);
			await saveTranslation(getUserStorage(), selected, targetLocale, {
				name: draft.name,
				text: draft.text,
				...(draft.material !== undefined ? { material: draft.material } : {}),
				...(draft.higher_level !== undefined ? { higher_level: draft.higher_level } : {}),
				...(draft.instance_name !== undefined ? { instance_name: draft.instance_name } : {}),
			});
			await deleteDraft(getUserStorage(), target); // saved → the cached draft is now redundant
			baseline = JSON.stringify(draft); // prevent the auto-save effect from re-spawning it
			await reloadContent();
			toast($_('translate.notice.saved'));
		} catch (e) {
			toast($_('translate.notice.notSaved'), { description: errText(e) });
		} finally {
			saving = false;
		}
	}

	// list-marker icon per tracked status. Extension recipe: a new LOC_STATUS member needs an icon here
	// + a `translate.status.<x>` i18n key; colour comes from the `.loc-mark.<status>` class.
	const LOC_MARK: Record<LocStatus, IconName> = {
		[LOC_STATUS.notStarted]: 'circle',
		[LOC_STATUS.machine]: 'bot',
		[LOC_STATUS.started]: 'circle-dot',
		[LOC_STATUS.outdated]: 'triangle-alert',
		[LOC_STATUS.reviewed]: 'check',
	};

	// set the tracked status for the selected row + target locale, then reload + re-point `selected` at
	// the fresh row so the control highlight and the list marker reflect the new stored value.
	async function setStatus(status: LocStatus) {
		if (!selected || saving || demo) return;
		saving = true;
		try {
			await saveLocStatus(getUserStorage(), selected, targetLocale, status);
			await reloadContent();
			selected = content.graph?.get(selected.effectiveId) ?? selected;
		} catch (e) {
			toast($_('translate.notice.notSaved'), { description: errText(e) });
		} finally {
			saving = false;
		}
	}
</script>

<svelte:head><title>{$_('nav.translate')} — Charnik</title></svelte:head>

{#if !graph}
	<Loading message={$_('compendium.loading')} error={content.error} />
{:else}
	<div class="page">
		<div class="subbar">
			<button class="pill-btn accent" onclick={() => goto(resolve(`compendium`))}>
				<Icon name="arrow-left" size={13} />
				{$_('compendium.backToBrowse')}
			</button>
			<span class="sep"></span>
			<select class="type-sel" bind:value={selectedType}>
				{#each types as t (t)}<option value={t}
						>{$_(`contentType.${t}`, { default: t.replace(/_/g, ' ') })}</option
					>{/each}
			</select>
			<span class="prog"
				>{$_('translate.progress', {
					values: { reviewed: reviewedCount, total: pool.length },
				})}</span
			>
			<!-- prose somebody keeps open while they do what it says, so a press pins it (ui.md ▸ rule 3) -->
			<button
				class="pill-btn"
				use:provenance={{
					markdown: canShareFiles
						? $_('translate.contribute.guide')
						: `${$_('translate.contribute.desktopOnly')}\n\n${$_('translate.contribute.guide')}`,
					pin: true,
				}}
			>
				<Icon name="book-open" size={13} />
				{$_('translate.contribute.button')}
			</button>
		</div>

		<div class="panes">
			<EntryList
				{groups}
				bind:searchValue={query}
				showEdition={app.activeEditions.length > 1}
				searchPlaceholder={$_('compendium.searchType', {
					values: { type: $_(`contentType.${selectedType}`, { default: selectedType }) },
				})}
				selectedId={selected?.effectiveId ?? null}
				onselect={(e) => (selected = e.row)}
			>
				{#snippet leading(e)}
					{@const st = locStatus(e.row.data, e.row.sourceLang, targetLocale)}

					<span class="loc-mark {st}" title={$_(`translate.status.${st}`)}>
						<Icon name={LOC_MARK[st]} size={12} label={$_(`translate.status.${st}`)} />
					</span>
				{/snippet}
			</EntryList>

			<div class="pane source">
				<div class="pane-head">
					<span class="panelabel eyebrow">{$_('translate.from')}</span>
					<LanguagePicker bind:value={sourceLocale} {locales} />
				</div>
				<WikiDetail detail={sourceDetail} />
			</div>

			<div class="pane target">
				<div class="pane-head">
					<span class="panelabel eyebrow target-label">{$_('translate.into')}</span>

					<LanguagePicker bind:value={targetLocale} {locales} allowAdd accent />
				</div>
				{#if targetLocale === sourceLocale}
					<p class="pick">
						{$_('translate.sameLanguage', {
							values: { language: sourceLocale.toUpperCase() },
						})}
					</p>
				{:else if selected}
					{@const st = locStatus(selected.data, selected.sourceLang, targetLocale)}
					<div class="status-row">
						<span class="status-label eyebrow">{$_('translate.status.label')}</span>
						<div class="status-seg" role="group" aria-label={$_('translate.status.label')}>
							{#each LOC_STATUS_ORDER as s (s)}
								<button
									class="status-opt {s}"
									class:cur={st === s}
									aria-pressed={st === s}
									disabled={saving || demo}
									onclick={() => setStatus(s)}
								>
									{$_(`translate.status.${s}`)}
								</button>
							{/each}
						</div>
					</div>
					<div
						class="target-edit"
						use:submitOnEnter={demo || saving ? undefined : () => void save()}
					>
						<WikiDetail detail={targetDetail} editable={!demo} {draft} />
					</div>
					<div class="save-row">
						{#if demo}
							<p class="demo-note">{$_('demo.readonly')}</p>
						{:else}
							<button class="save" onclick={save} disabled={saving}>
								{saving ? $_('translate.saving') : $_('translate.save')}
							</button>
						{/if}
					</div>
				{:else}
					<p class="pick">{$_('translate.pickEntry')}</p>
				{/if}
			</div>
		</div>
	</div>
{/if}

<style>
	.subbar {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-2) 0 var(--space-3);
		flex-wrap: wrap;
	}
	.tlabel {
		font-size: var(--font-size-micro);
	}
	.pane-head {
		display: flex;
		align-items: center;
		gap: var(--space-2-5);
		margin-bottom: var(--space-3);
	}
	.pane-head .panelabel {
		margin-bottom: 0;
	}
	.sep {
		width: 1px;
		height: var(--size-5);
		background: var(--color-border);
	}
	.type-sel {
		font-family: var(--font-body);
		font-size: var(--font-size-sm);
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius);
		padding: var(--space-1) var(--space-2-5);
		color: var(--color-text);
	}
	.prog {
		margin-inline-start: auto;
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.page {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
	}
	.panes {
		display: grid;
		/* min 0: a pane's widest content (the status control, a stat card) wraps rather than pushing
		   the pane past the page, where the clip cut it */
		grid-template-columns: minmax(240px, 320px) minmax(0, 1fr) minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr); /* single row fills the page → each column scrolls itself */
		gap: var(--space-3);
		flex: 1;
		min-height: 0;
		overflow: hidden;
	}
	.pane {
		border-inline-start: var(--border-thin) solid var(--color-border);
		padding-inline-start: var(--space-3-5);
		overflow: auto; /* source / target scroll independently of the list */
		min-height: 0;
	}
	.panelabel {
		font-size: var(--font-size-micro);
		margin-bottom: var(--space-2-5);
	}
	.panelabel.target-label {
		color: var(--color-accent-bright);
	}
	.loc-mark {
		width: 15px;
		text-align: center;
		font-size: var(--font-size-xs);
	}
	.loc-mark.not_started {
		color: var(--color-text-muted);
	}
	.loc-mark.machine {
		color: var(--color-accent-bright);
	}
	.loc-mark.started {
		color: var(--color-resource);
	}
	.loc-mark.outdated {
		color: var(--color-warning);
	}
	.loc-mark.reviewed {
		color: var(--color-good);
	}
	.status-row {
		display: flex;
		align-items: center;
		gap: var(--space-2-5);
		flex-wrap: wrap;
		margin-bottom: var(--space-3-5);
	}
	.status-label {
		font-size: var(--font-size-micro);
	}
	.status-seg {
		display: inline-flex;
		flex-wrap: wrap;
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius);
		overflow: hidden;
	}
	.status-opt {
		font-family: var(--font-body);
		font-size: var(--font-size-xs);
		background: var(--color-surface-2);
		color: var(--color-text-muted);
		border: 0;
		border-inline-start: var(--border-thin) solid var(--color-border);
		padding: var(--space-1-5) var(--space-3);
		cursor: pointer;
	}
	.status-opt:first-child {
		border-inline-start: 0;
	}
	.status-opt:hover:not(:disabled) {
		color: var(--color-text);
		background: var(--color-surface);
	}
	.status-opt.cur {
		color: var(--color-text);
		font-weight: 600;
		background: var(--color-surface);
	}
	.status-opt.cur.machine {
		color: var(--color-accent-bright);
	}
	.status-opt.cur.started {
		color: var(--color-resource);
	}
	.status-opt.cur.outdated {
		color: var(--color-warning);
	}
	.status-opt.cur.reviewed {
		color: var(--color-good);
	}
	.status-opt:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.save-row {
		margin-top: var(--space-3-5);
	}
	.save {
		font-family: var(--font-body);
		font-weight: 600;
		font-size: var(--font-size-body);
		border-radius: var(--radius);
		padding: var(--space-2) var(--space-4-25);
		border: var(--border-thin) solid var(--color-accent-deep);
		background: var(--color-accent-deep);
		color: var(--color-accent-text);
		cursor: pointer;
	}
	.save:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.demo-note {
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius);
		padding: var(--space-2-5) var(--space-3);
		margin: 0;
	}
	.pick {
		color: var(--color-text-muted);
		padding: var(--space-4-5) 0;
	}
	/* only the Enter-saves boundary (ui.md ▸ rule 19): the pane lays out its children as before */
	.target-edit {
		display: contents;
	}
</style>
