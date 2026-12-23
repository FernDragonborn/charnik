<script lang="ts">
	// Compendium — the same two-pane shape as the Spellbook (d-spellmgr), read-only: a grouped
	// list of every content row + the wiki detail from its CSV. Reuses EntryList + WikiDetail.
	import { detailsMenu } from '#lib/actions/detailsMenu.ts';
	import { rowGrid } from '#lib/actions/rowGrid.ts';
	import { differingColumns, editionsOf, foldEditions } from '#lib/content/edition-pairs.ts';
	import { titleCase } from '#lib/util/format.ts';
	import { foldForSearch } from '#lib/util/search-fold.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { sayIfFails, toast } from '#lib/toast/toast.ts';
	import { onMount, tick, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { FINGER_QUERY, NARROW_WINDOW_QUERY } from '#lib/config/narrow-window.ts';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { BASE_PATH } from '#lib/config/base-path.ts';
	import { content, loadContentStore, reloadContent } from '#lib/content/store.svelte.ts';
	import { rowName, type LoadedRow } from '#lib/content/loader.ts';
	import { hasProse, type ContentType } from '#lib/content/schemas.ts';
	import {
		buildDetail,
		sourceLabel,
		compendiumEntryPath,
		localizedName,
		editionLabel,
	} from '#lib/content/detail.ts';
	import { toEntryGroups } from '#lib/content/entry-list.ts';
	import { foldedNames, mostlyUnnamedIn } from '#lib/content/search.ts';
	import { getSpellAccess } from '#lib/content/spellAccess.ts';
	import { weaponPropertyRowsFor } from '#lib/content/weapon-properties.ts';
	import {
		groupingsFor,
		facetFor,
		groupRows,
		distinctValues,
		fieldValues,
		byDisplayName,
		valueLabel,
	} from '#lib/content/grouping.ts';
	import EntryList from '#lib/components/EntryList.svelte';
	import WikiDetail from '#lib/components/WikiDetail.svelte';
	import Loading from '#lib/components/Loading.svelte';
	import LanguagePicker from '#lib/components/LanguagePicker.svelte';
	import EditContentForm from '#lib/components/EditContentForm.svelte';
	import ArticleHistory from './ArticleHistory.svelte';
	import ForkLine from './ForkLine.svelte';
	import LinkedRows from '#lib/components/LinkedRows.svelte';
	import DraftsPane from '#lib/components/DraftsPane.svelte';
	import OrphanDialog from '#lib/components/OrphanDialog.svelte';
	import SchemaDiscardDialog from '#lib/components/SchemaDiscardDialog.svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import { getUserStorage } from '#lib/storage/provider.ts';
	import { removeHomebrewRow, rowToDraft, HOMEBREW_SOURCE } from '#lib/content/homebrew.ts';
	import {
		findOrphanDrafts,
		findDraftRow,
		findStaleDrafts,
		findUnreadableDrafts,
		discardDrafts,
		deleteDraftFiles,
		writeDraft,
		type DraftEnvelope,
	} from '#lib/drafts/store.ts';
	import { isRowActive } from '#lib/content/sources.svelte.ts';
	import { app, inActiveEdition } from '#lib/stores/app.svelte.ts';
	import { ui } from '#lib/stores/ui.svelte.ts';
	import { readStored, writeStored } from '#lib/util/persist.ts';

	const inEdition = (r: LoadedRow) => inActiveEdition(r.systems);
	const showEdition = $derived(app.activeEditions.length > 1);

	// shared reactive store → a live content refresh re-renders every derived list below, no reload
	const graph = $derived(content.graph);
	// Every type that carries a NAME, which is one more than the article types: `resource` and
	// `resource_option` are data tables rather than articles, but authoring one is only possible where
	// its rows are listed, and "everything is doable from the UI" is a shipped invariant. Translate
	// already lists exactly this set. The pure lookup tables (slot matrices, join rows) have no name
	// to show and stay out. Search is still article-only, so the palette does not surface a spend row.
	const types = $derived(graph ? [...graph.byType.keys()].filter(hasProse).sort() : []);

	// CONTENT language — independent of the app UI language: a picker over the locales that actually
	// exist in the CSVs (graph.locales). Persisted; defaults to the UI locale on first run, then sticks.
	const LOCALE_KEY = 'charnik:compendium-locale';
	let contentLocale = $state(readStored<string>(LOCALE_KEY) ?? app.activeLocale);
	const contentLocales = $derived(graph?.locales ?? ['en']);
	$effect(() => writeStored(LOCALE_KEY, contentLocale));
	// localized display name for a row (the chosen content locale, English fallback)
	const localName = (r: LoadedRow) => localizedName(r, contentLocale);
	const classNameOf = (effectiveId: string, fallback: string): string => {
		const row = graph?.get(effectiveId);
		return row ? localName(row) : fallback;
	};
	let selectedType = $state<ContentType>('spell');
	let query = $state('');
	let selected = $state<LoadedRow | null>(null);
	const phone = new MediaQuery(`${NARROW_WINDOW_QUERY} and ${FINGER_QUERY}`);
	let optionsOpen = $state(false);
	let resultsPane = $state<HTMLDivElement | null>(null);
	let entryPane = $state<HTMLDivElement | null>(null);
	let browsePosition: { scroll: number; focus: HTMLElement | null } | null = null;
	let displayedArticle = '';
	let groupBy = $state('level');
	let groupOpen = $state(false);
	let sourceFilter = $state<Set<string>>(new Set()); // empty = all sources
	let facetFilter = $state<Set<string>>(new Set()); // empty = all facet values
	let adding = $state(false); // right pane shows the homebrew authoring form (new entry)
	let editRow = $state<LoadedRow | null>(null); // right pane edits THIS existing row (editor mode)
	let showDrafts = $state(false); // right pane shows the pending-drafts list
	let pickerOpen = $state(false); // the "Edit compendium" mode menu (translate / editor / add)
	// resuming a pending add-draft: the form is handed the GUID + saved fields to restore
	let resumeAdd = $state<{ guid: string; data: Record<string, string> } | undefined>(undefined);
	// orphan reassign: a non-empty queue shows the step-through dialog (starting at `orphanStart`)
	let orphanQueue = $state<DraftEnvelope[]>([]);
	let orphanStart = $state<DraftEnvelope | null>(null);
	// drafts from an older content schema that can't be migrated → warn before discarding
	let staleDrafts = $state<DraftEnvelope[]>([]);
	/** Draft files that no longer parse — surfaced through the SAME dialog as the stale ones. */
	let unreadableDrafts = $state<string[]>([]);

	onMount(async () => {
		await loadContentStore();
		if (!types.includes(selectedType)) selectedType = types[0] ?? selectedType;
		groupBy = groupingsFor(selectedType)[0]?.key ?? groupBy;
		sayIfFails($_('app.actionFailed'), detectStaleDrafts());
		sayIfFails($_('app.actionFailed'), detectOrphans());
	});

	// on load, warn if any cached draft was saved under a different content schema (it will be dropped —
	// surface it so the user's unsaved work doesn't vanish silently).
	async function detectStaleDrafts() {
		const storage = getUserStorage();
		staleDrafts = await findStaleDrafts(storage);
		// a damaged file is the same news to the user as an unmigratable one: unfinished work that
		// cannot come back. It used to be skipped in silence (NULL-1).
		unreadableDrafts = await findUnreadableDrafts(storage);
	}
	async function discardStale() {
		const storage = getUserStorage();
		await discardDrafts(storage, staleDrafts);
		await deleteDraftFiles(storage, unreadableDrafts);
		staleDrafts = [];
		unreadableDrafts = [];
	}

	// on load, surface any draft whose target row is gone (deleted / renamed / source disabled) — the
	// only way an orphan is reachable, since auto-restore-on-open never fires for a vanished target.
	async function detectOrphans() {
		const g = graph;
		if (!g) return;
		const orphans = await findOrphanDrafts(getUserStorage(), (eid) => !!g.get(eid));
		if (orphans.length) openOrphans(orphans, orphans[0]);
	}
	function openOrphans(orphans: DraftEnvelope[], startAt: DraftEnvelope | undefined) {
		if (!startAt) return;
		orphanQueue = orphans;
		orphanStart = startAt;
	}
	function closeOrphans(resume?: DraftEnvelope) {
		orphanQueue = [];
		orphanStart = null;
		if (resume) resumeDraft(resume);
	}

	// route a resumed draft to the right editor: translate → /translate preselected; add → the edit form.
	function resumeDraft(env: DraftEnvelope) {
		const t = env.target;
		if (t.kind === 'translate') {
			const qs = new URLSearchParams({
				type: t.type,
				source: t.source,
				id: t.id,
				locale: t.locale,
				...(t.scope !== undefined ? { scope: t.scope } : {}),
			});

			void goto(resolve(`translate?${qs.toString()}`));
		} else if (t.kind === 'add') {
			resumeAdd = { guid: t.addGuid, data: env.data as Record<string, string> };
			selectedType = t.type;
			showDrafts = false;
			adding = true;
			editRow = null;
		} else if (t.kind === 'editor') {
			const g = graph;
			const row = g ? findDraftRow(t, (eid) => g.get(eid)) : undefined;
			if (row) openEditor(row);
		}
	}

	// open editor mode for a row (edit all its fields in place; a shipped row forks to homebrew on save)
	function openEditor(row: LoadedRow) {
		selectedType = row.type;
		showDrafts = false;
		adding = false;
		resumeAdd = undefined;
		editRow = row;
	}

	// deep-link: /compendium/<type>/<source>/<id> opens that entry (rest-param route served by
	// the 404.html SPA fallback). Source is in the path because a slug is unique only per TYPE,
	// not across editions/sources ("fireball" exists in both 5e and 5.5e) → type:source:id is
	// the unique effectiveId. Depends only on the URL param + graph (untrack the rest) so
	// clicking a type chip isn't reverted by this effect.
	const entryParam = $derived(page.params.entry ?? '');
	const resultList = () => resultsPane?.querySelector<HTMLElement>('[role="listbox"]');
	function restoreResults() {
		const list = resultList();
		if (!list) return;
		const focus = browsePosition?.focus?.isConnected ? browsePosition.focus : list;
		focus.focus({ preventScroll: true });
		list.scrollTop = browsePosition?.scroll ?? 0;
	}

	function backToResults() {
		optionsOpen = false;
		const depth = page.state.compendiumTrailDepth ?? 0;
		if (browsePosition && depth > 0) {
			history.go(-depth);
			return;
		}
		void goto(resolve('compendium'), { replace: true, reset: false });
	}
	// clicking a row updates the URL so the current entry is shareable. Walking the list REPLACES the
	// entry (no history spam), but the first entry opened from the bare list, and a linked row followed
	// out of an article, each PUSH one: Back then returns to the list, or to the parent article, rather
	// than out of the compendium.
	/** An article of another section, opened out of this one's search: the list it came from stays. */
	let openedFromList = '';
	function openEntry(row: LoadedRow, { follow = false }: { follow?: boolean } = {}) {
		if (!entryParam) {
			const focus = document.activeElement;
			browsePosition = {
				scroll: resultList()?.scrollTop ?? 0,
				focus: focus instanceof HTMLElement && resultsPane?.contains(focus) ? focus : null,
			};
		}
		const parent = selected;
		adding = false;
		editRow = null;
		showDrafts = false;
		selected = row;
		optionsOpen = false;
		goToEntry(compendiumEntryPath(BASE_PATH, row.type, row.source, row.data.id), follow, parent);
	}
	function goToEntry(path: string, follow: boolean, parent: LoadedRow | null) {
		const followed = follow && entryParam !== '' && !!parent;
		void goto(path, {
			replace: !follow && entryParam !== '',
			reset: false,
			state: {
				compendiumTrailDepth: entryParam
					? (page.state.compendiumTrailDepth ?? 0) + (followed ? 1 : 0)
					: 1,
				// set by a followed link, kept while the reader walks the list or switches the edition
				compendiumParentTitle:
					followed && parent
						? localName(parent)
						: entryParam
							? (page.state.compendiumParentTitle ?? '')
							: '',
			},
		});
	}
	// A link inside an article (a class's subclasses, an item's base weapon) is a plain anchor, so it is
	// caught here and goes through the same trail as a linked row: Back returns to the article it was in.
	function followArticleLink(event: MouseEvent) {
		if (event.defaultPrevented || event.button !== 0) return;
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
		if (!(link instanceof HTMLAnchorElement) || link.origin !== location.origin) return;
		if (!link.pathname.startsWith(`${resolve('compendium')}/`)) return;
		event.preventDefault();
		goToEntry(link.pathname, true, selected);
	}
	$effect(() => {
		const g = graph;
		const parts = entryParam.split('/').filter(Boolean);
		const trailDepth = page.state.compendiumTrailDepth ?? 0;
		if (!g) return;
		if (parts.length < 2) {
			displayedArticle = '';
			if (untrack(() => selected)) {
				selected = null;
				void tick().then(restoreResults);
			}
			return;
		}
		const t = parts[0];
		const id = parts[parts.length - 1];
		const source = parts.slice(1, -1).join('/'); // "" for legacy type/id links
		untrack(() => {
			if (!types.includes(t as ContentType)) return;
			const fromList = openedFromList === `${t}:${source}:${id}`;
			if (selectedType !== t && !fromList && !(trailDepth && (selected || browsePosition))) {
				selectedType = t as ContentType;
				groupBy = groupingsFor(selectedType)[0]?.key ?? groupBy;
				sourceFilter = new Set();
				facetFilter = new Set();
			}
			const rows = g.list(t as ContentType);

			selected =
				(source && g.get(`${t}:${source}:${id}`)) || rows.find((r) => r.data.id === id) || null;
			if (phone.current && selected && displayedArticle !== entryParam) {
				void tick().then(() => {
					entryPane?.querySelector('article')?.scrollTo({ top: 0 });
					entryPane?.focus({ preventScroll: true });
				});
			}
			displayedArticle = entryParam;
		});
	});

	// all rows of the type in the active editions — the pool the filters/facets draw from
	// browse pool = rows of the type, in an active edition, AND active per the Settings source/collision
	// config (two-dimensional filtering + collision resolution; live via the reactive sourceConfig).
	const pool = $derived(
		graph
			? graph
					.list(selectedType)
					.filter(inEdition)
					.filter((r) => isRowActive(r))
			: [],
	);
	const groupings = $derived(groupingsFor(selectedType));
	const facet = $derived(facetFor(selectedType));
	const sources = $derived([...new Set(pool.map((r) => r.source))].sort());
	const facetValues = $derived(facet ? distinctValues(pool, facet.key, graph) : []);

	const searchNames = $derived(graph ? foldedNames(graph) : new Map<string, string[]>());
	const nameHas = (r: LoadedRow, q: string) =>
		searchNames.get(r.effectiveId)?.some((name) => name.includes(q)) ?? false;
	const rows = $derived.by(() => {
		const q = foldForSearch(query.trim());
		return pool
			.filter((r) => {
				if (sourceFilter.size && !sourceFilter.has(r.source)) return false;
				if (facet && facetFilter.size) {
					// every value the row has: a `+1/+2/+3` weapon is found under each of its rarities
					if (!fieldValues(r, facet.key, graph).some((v) => facetFilter.has(v))) return false;
				}
				return !q || nameHas(r, q);
			})
			.sort(byDisplayName(localName, contentLocale));
	});
	// an article in both editions is ONE row, standing for the edition the reader switched to
	// (`internals/content.md` ▸ One article, two editions); its editions are the ones the list would show
	const shownEditions = (row: LoadedRow): LoadedRow[] =>
		graph ? editionsOf(row, graph).filter((r) => inEdition(r) && isRowActive(r)) : [row];
	const folded = $derived(foldEditions(rows, selected));
	const selectedEditions = $derived(selected ? shownEditions(selected) : []);
	const otherEdition = $derived(
		selectedEditions.find((r) => r.effectiveId !== selected?.effectiveId) ?? null,
	);
	const differences = $derived(
		selected && otherEdition
			? differingColumns(selected, otherEdition).map((column) =>
					$_(`contentField.${column}`, { default: titleCase(column.replace(/_/g, ' ')) }),
				)
			: [],
	);

	const entryGroups = (grouped: { label: string; rows: LoadedRow[] }[]) =>
		toEntryGroups(grouped, localName, $_).map((group) => ({
			...group,
			entries: group.entries.map((entry) => {
				const editions = shownEditions(entry.row);
				return editions.length > 1
					? {
							...entry,
							editions: editions.map((r) => ({
								label: editionLabel(r.systems),
								current: r === entry.row,
							})),
						}
					: entry;
			}),
		}));
	const openGroups = $derived(
		entryGroups(groupRows(folded, groupBy, { type: selectedType, t: $_, graph })),
	);
	// the search answers for the whole compendium: the open section first, then every other one that has
	// the word. A single letter would list half the books, so it stays inside the section.
	const otherGroups = $derived.by(() => {
		const q = foldForSearch(query.trim());
		if (!graph || q.length < 2) return [];
		return types
			.filter((type) => type !== selectedType)
			.flatMap((type) => {
				const found = graph
					.list(type)
					.filter((r) => nameHas(r, q) && inEdition(r) && isRowActive(r))
					.sort(byDisplayName(localName, contentLocale));
				const label = $_('compendium.elsewhere', {
					values: { type: $_(`contentType.${type}`) },
				});
				return found.length ? [{ label, rows: foldEditions(found, selected) }] : [];
			});
	});
	const groups = $derived([
		...(otherGroups.length && !openGroups.some((g) => g.entries.length)
			? [{ label: '', entries: [] }]
			: openGroups),
		...entryGroups(otherGroups),
	]);
	const emptyHint = $derived(
		query.trim() === ''
			? ''
			: $_(
					mostlyUnnamedIn(pool, contentLocale) ? 'app.noMatchesTryEnglish' : 'app.noMatchesTryPart',
				),
	);
	// spell "Available to" comes from the reverse UNION access index (inline classes ∪ spell_lists),
	// NOT the raw column — so a class that gained the spell class-side still shows, with provenance.
	const availableTo = $derived.by(() => {
		if (!graph || !selected || selected.type !== 'spell') return undefined;
		const seen = new Set<string>();
		return getSpellAccess(graph)
			.classesForSpell(selected.effectiveId)
			.map((e) => ({
				name: classNameOf(e.classEffectiveId, e.classId),
				homebrew: e.via === 'spell_list',
			}))
			.filter((x) => (seen.has(x.name) ? false : seen.add(x.name)));
	});
	const detail = $derived(
		selected
			? buildDetail(selected, selectedType, {
					locale: contentLocale,
					graph,
					...(availableTo ? { availableTo } : {}),
					...(graph && selected.type === 'item'
						? { propertyRows: weaponPropertyRowsFor(graph, selected) }
						: {}),
				})
			: null,
	);
	// editor mode = a two-panel BEFORE | AFTER: the current rendered article (read-only) beside the
	// editable form, so you see the original next to your changes.
	const editorBefore = $derived(
		editRow ? buildDetail(editRow, editRow.type, { locale: contentLocale, graph }) : null,
	);
	// the editor is a 3-column view — ask the shell for the full viewport width (like translate);
	// cleared when editing ends or the page unmounts.
	$effect(() => {
		ui.fullBleed = !!editRow;
		return () => {
			ui.fullBleed = false;
		};
	});

	// homebrew rows (the user's own) can be deleted or pulled back into a draft; shipped rows can't.
	const isHomebrew = (r: LoadedRow | null) => r?.source === HOMEBREW_SOURCE;

	const ARTICLE_TAB = { article: 'article', history: 'history' } as const;
	type ArticleTab = (typeof ARTICLE_TAB)[keyof typeof ARTICLE_TAB];
	let articleTab = $state<ArticleTab>(ARTICLE_TAB.article);
	// another row opens on its article, never on the history the last one was showing
	$effect(() => {
		void selected?.effectiveId;
		articleTab = ARTICLE_TAB.article;
	});
	let confirmDelete = $state<LoadedRow | null>(null); // non-null → the delete-confirm dialog is open

	// A fork's own row gone, the view lands on the row it was forked from — same id, an edition in
	// common — and not on whichever edition's row the URL's bare id finds first.
	// No such row (the user's own article) leaves the list with nothing open.
	async function leaveRemovedRow(row: LoadedRow) {
		const original =
			graph
				?.list(row.type)
				.find(
					(r) =>
						r.id === row.id &&
						r.source !== row.source &&
						r.systems.some((s) => row.systems.includes(s)),
				) ?? null;
		selected = original;
		editRow = null;
		await reloadContent();
		await goto(
			original
				? compendiumEntryPath(BASE_PATH, original.type, original.source, original.data.id)
				: resolve('compendium'),
			{ replace: true, reset: false },
		);
	}

	// remove the row from its homebrew CSV, reload, and leave it. (A fork coexists with the shipped
	// original — sort, not hide — so deleting it doesn't affect the original.)
	async function deleteRow(row: LoadedRow) {
		await removeHomebrewRow(getUserStorage(), row.type, `${row.root}/${row.file}`, row.id);
		confirmDelete = null;
		await leaveRemovedRow(row);
		toast($_('compendium.deletedEntry', { values: { name: rowName(row) } }));
	}

	// "not ready yet" → move the homebrew row back to an unfinished DRAFT (a new add-draft seeded from
	// it) and remove it from the compendium, so it can be finished + re-saved later from Drafts.
	async function convertToDraft(row: LoadedRow) {
		const storage = getUserStorage();
		await writeDraft(
			storage,
			{ kind: 'add', type: row.type, addGuid: crypto.randomUUID() },
			rowToDraft(row),
		);
		await removeHomebrewRow(storage, row.type, `${row.root}/${row.file}`, row.id);
		await leaveRemovedRow(row);
		showDrafts = true; // land in the drafts list so the user sees where it went
	}

	// in any authoring mode (editor / add / drafts), the "Edit compendium" picker becomes a single
	// "back to compendium" action that returns to plain browsing.
	const inMode = $derived(!!editRow || adding || showDrafts);
	// the article a followed link left, while there is one to go back to
	const parentTitle = $derived(page.state.compendiumParentTitle ?? '');
	$effect(() => {
		const pane = entryPane;
		pane?.addEventListener('click', followArticleLink);
		return () => pane?.removeEventListener('click', followArticleLink);
	});
	function exitMode() {
		editRow = null;
		adding = false;
		showDrafts = false;
		resumeAdd = undefined;
	}
	const groupLabel = $derived(groupings.find((g) => g.key === groupBy)?.labelKey ?? '');
	const activeFilters = $derived(sourceFilter.size + facetFilter.size);

	function pick(type: ContentType) {
		selectedType = type;
		selected = null;
		adding = false;
		editRow = null;
		showDrafts = false;
		resumeAdd = undefined;
		query = '';
		groupBy = groupingsFor(type)[0]?.key ?? groupBy;
		sourceFilter = new Set();
		facetFilter = new Set();
		// the phone reads one pane at a time, so a type picked there is a return to the list
		if (entryParam && phone.current)
			void goto(resolve('compendium'), { replace: true, reset: false });
	}

	// homebrew authoring: open a blank editable article for the current type; on save reload the
	// graph (so the new row is merged in) and open it.
	async function onSaved(id: string, savedType: ContentType) {
		adding = false;
		editRow = null;
		resumeAdd = undefined;
		const g = await reloadContent(); // merge the new/edited homebrew row + rotate guid → lists recompute
		if (!g) return; // load failed — the error surfaces via the content store
		// the TYPE the form saved, not `selectedType`: the deep-link effect re-runs on the new graph
		// and restores the browsed entry's type, so the picker's type can have moved on by now
		const row = g.get(`${savedType}:Homebrew:${id}`);
		if (!row) return;
		openEntry(row);
		toast.success($_('compendium.savedEntry', { values: { name: rowName(row) } }));
	}
	// HOMEBREW-LINKED: author a row of the linked table the article being read owns (a subclass's
	// features, a species' lineages). The join columns are ids nobody can guess, so the form opens
	// with them filled — without this a homebrew subclass is a row that can never be given a feature.
	function addLinkedRow(type: ContentType, prefill: Record<string, string>) {
		pick(type);
		resumeAdd = { guid: crypto.randomUUID(), data: prefill };
		adding = true;
	}

	function toggle(set: Set<string>, v: string) {
		const next = new Set(set);
		if (next.has(v)) next.delete(v);
		else next.add(v);
		return next;
	}
</script>

<svelte:head><title>{$_('nav.compendium')} — Charnik</title></svelte:head>

{#if !graph}
	<Loading message={$_('compendium.loading')} error={content.error} />
{:else if types.length === 0}
	<div class="loading empty-content">
		<h2>{$_('compendium.emptyTitle')}</h2>
		<p>{$_('compendium.emptyBody')}</p>
		<!-- the section's name is bold, so it stays its own element rather than markup inside a key -->
		<p class="muted">
			{$_('compendium.emptyWhere')} <b>{$_('compendium.settingsData')}</b>.
		</p>
	</div>
{:else}
	<div class="page" class:phone={phone.current} class:reader={!!selected || inMode}>
		{#if phone.current}
			<div class="compact-controls">
				{#if selected && !inMode}
					<button class="pill-btn" onclick={backToResults}>
						<Icon name="arrow-left" />
						{$_('compendium.backToResults')}
					</button>
				{/if}
				<button
					class="pill-btn"
					aria-expanded={optionsOpen}
					aria-controls="compendium-types compendium-toolbar"
					onclick={() => (optionsOpen = !optionsOpen)}
				>
					{$_('compendium.browseOptions')}{activeFilters ? ` · ${activeFilters}` : ''}
				</button>
			</div>
		{/if}
		<!-- one Tab stop, the chips walked by the arrows -->
		<nav
			id="compendium-types"
			class="types"
			hidden={phone.current && !optionsOpen}
			aria-label={$_('compendium.types')}
			use:rowGrid={'.types-row'}
			data-region
		>
			<div class="types-row">
				{#each types as t (t)}
					<Chip active={t === selectedType} onclick={() => pick(t)}>
						{$_(`contentType.${t}`, { default: t.replace(/_/g, ' ') })}
						<span class="count">
							{graph.list(t).filter((r) => inEdition(r) && isRowActive(r)).length}
						</span>
					</Chip>
				{/each}
			</div>
		</nav>

		<div
			id="compendium-toolbar"
			class="controls"
			hidden={phone.current && !optionsOpen}
			data-region
		>
			<details class="disclosure" bind:open={groupOpen} use:detailsMenu>
				<summary class="pill-btn">
					{$_('compendium.grouping')} · <b>{groupLabel ? $_(groupLabel) : ''}</b>
				</summary>
				<div class="dropdown-menu">
					{#each groupings as g (g.key)}
						<button
							class="dropdown-option"
							class:on={groupBy === g.key}
							aria-pressed={groupBy === g.key}
							onclick={() => {
								groupBy = g.key;
								groupOpen = false;
							}}
						>
							{$_(g.labelKey)}
						</button>
					{/each}
				</div>
			</details>

			{#if sources.length > 1 || facetValues.length}
				<details class="disclosure" use:detailsMenu>
					<summary class="pill-btn">
						{$_('compendium.filter')}{activeFilters ? ` · ${activeFilters}` : ''}
					</summary>
					<div class="dropdown-menu wide">
						{#if sources.length > 1}
							<div class="dropdown-section eyebrow">{$_('contentField.source')}</div>
							<div class="ddchips">
								{#each sources as s (s)}
									<Chip
										active={sourceFilter.has(s)}
										onclick={() => (sourceFilter = toggle(sourceFilter, s))}
									>
										{sourceLabel(s)}
									</Chip>
								{/each}
							</div>
						{/if}
						{#if facet && facetValues.length}
							<div class="dropdown-section eyebrow">{$_(facet.labelKey)}</div>
							<div class="ddchips scroll">
								{#each facetValues as v (v)}
									<Chip
										active={facetFilter.has(v)}
										onclick={() => (facetFilter = toggle(facetFilter, v))}
									>
										{valueLabel(v, facet.key, { type: selectedType, t: $_, graph })}
									</Chip>
								{/each}
							</div>
						{/if}
						{#if activeFilters}
							<button
								class="ddclear"
								onclick={() => {
									sourceFilter = new Set();
									facetFilter = new Set();
								}}
							>
								{$_('compendium.clearFilters')}
							</button>
						{/if}
					</div>
				</details>
			{/if}

			{#if contentLocales.length > 1}
				<label class="lang-control">
					<span class="lang-label eyebrow">{$_('settings.language')}</span>
					<LanguagePicker bind:value={contentLocale} locales={contentLocales} />
				</label>
			{/if}

			{#if inMode}
				<button class="back-to-browse pill-btn accent" onclick={exitMode}>
					<Icon name="arrow-left" size={13} />
					{$_('compendium.backToBrowse')}
				</button>
			{:else}
				<details class="mode-picker" bind:open={pickerOpen} use:detailsMenu>
					<summary class="pill-btn accent">
						<Icon name="book-open" size={13} />
						{$_('compendium.editMode')}
					</summary>
					<!-- One entry for all content-authoring modes; each opens in the right pane. Editor edits
			     the currently-selected entry (a shipped row forks to homebrew on save). -->
					<div class="mode-menu">
						<button
							class="mode-item"
							onclick={() => {
								pickerOpen = false;
								void goto(resolve(`translate`));
							}}
						>
							<b>{$_('compendium.modeTranslate')}</b><small>
								{$_('compendium.modeTranslateHint')}
							</small>
						</button>
						<button
							class="mode-item"
							onclick={() => {
								pickerOpen = false;
								resumeAdd = undefined;
								editRow = null;
								showDrafts = false;
								adding = true;
							}}
						>
							<b>{$_('compendium.modeAdd')}</b><small>
								{$_('compendium.modeAddHint', {
									values: {
										type: $_(`contentType.${selectedType}`, {
											default: selectedType.replace(/_/g, ' '),
										}),
									},
								})}
							</small>
						</button>
						<button
							class="mode-item"
							aria-disabled={selected ? undefined : true}
							onclick={() => {
								pickerOpen = false;
								if (selected) openEditor(selected);
							}}
						>
							<b>{$_('compendium.modeEditor')}</b>
							<small>
								{selected
									? $_('compendium.modeEditorHint', {
											values: { name: localName(selected) },
										})
									: $_('compendium.modeEditorEmpty')}
							</small>
						</button>
						<button
							class="mode-item"
							onclick={() => {
								pickerOpen = false;
								adding = false;
								editRow = null;
								showDrafts = true;
							}}
						>
							<b>{$_('compendium.modeDrafts')}</b><small>{$_('compendium.modeDraftsHint')}</small>
						</button>
					</div>
				</details>
			{/if}
		</div>
		<div class="two-column">
			<div class="results-pane" bind:this={resultsPane}>
				<EntryList
					{groups}
					bind:searchValue={query}
					{showEdition}
					{emptyHint}
					searchPlaceholder={$_('compendium.searchType', {
						values: { type: $_(`contentType.${selectedType}`) },
					})}
					selectedId={selected?.effectiveId ?? null}
					onselect={(e) => {
						openedFromList = e.row.effectiveId;
						openEntry(e.row);
					}}
				>
					{#snippet trailing(e)}
						{#if isHomebrew(e.row)}<span class="homebrew-mark">
								{$_('compendium.homebrewMark')}
							</span>{/if}
					{/snippet}
				</EntryList>
			</div>
			<!-- one F6 region for whatever the right side shows: the article, its editor, the drafts -->
			<div class="entry-pane" bind:this={entryPane} tabindex="-1" data-region>
				{#if parentTitle && !inMode}
					<button class="pill-btn trail-back" onclick={() => history.back()}>
						<Icon name="arrow-left" />
						{$_('compendium.backTo', { values: { title: parentTitle } })}
					</button>
				{/if}
				{#if showDrafts && graph}
					<DraftsPane
						{graph}
						onResume={resumeDraft}
						onResolveOrphans={(orphans, startAt) => openOrphans(orphans, startAt)}
					/>
				{:else if editRow}
					{#key editRow.effectiveId}
						<div class="editor-2pane">
							<div class="epane before">
								<div class="epane-label eyebrow">{$_('compendium.paneCurrent')}</div>
								<WikiDetail detail={editorBefore} />
							</div>
							<div class="epane after">
								<div class="epane-label eyebrow edit">{$_('compendium.paneEdit')}</div>
								<EditContentForm
									type={editRow.type}
									editRow={editRow ?? undefined}
									onsave={(id, savedType) =>
										sayIfFails($_('app.actionFailed'), onSaved(id, savedType))}
									oncancel={() => (editRow = null)}
									ondelete={() => (confirmDelete = editRow)}
								/>
							</div>
						</div>
					{/key}
				{:else if adding}
					{#key resumeAdd?.guid ?? selectedType}
						<EditContentForm
							type={selectedType}
							onsave={(id, savedType) => sayIfFails($_('app.actionFailed'), onSaved(id, savedType))}
							oncancel={() => {
								adding = false;
								resumeAdd = undefined;
							}}
							resumeGuid={resumeAdd?.guid}
							resumeDraft={resumeAdd?.data}
						/>
					{/key}
				{:else}
					{#snippet history()}
						{#if selected}<ArticleHistory rowKey={selected.effectiveId} />{/if}
					{/snippet}
					<WikiDetail
						{detail}
						replaceBody={articleTab === ARTICLE_TAB.history ? history : undefined}
					>
						{#snippet actions()}
							{#if selected && graph}
								<ForkLine
									row={selected}
									{graph}
									onopen={(row) => openEntry(row, { follow: true })}
								/>
							{/if}
							<div
								class="segment-group article-tabs"
								role="tablist"
								aria-label={$_('compendium.history.tabs')}
							>
								{#each Object.values(ARTICLE_TAB) as tab (tab)}
									<button
										role="tab"
										class:on={articleTab === tab}
										aria-selected={articleTab === tab}
										onclick={() => (articleTab = tab)}
									>
										{$_(`compendium.history.tab.${tab}`)}
									</button>
								{/each}
							</div>
						{/snippet}
						{#snippet titleAside()}
							{#if selectedEditions.length > 1}
								<div class="segment-group" role="group" aria-label={$_('compendium.edition')}>
									{#each selectedEditions as edition (edition.effectiveId)}
										<button
											class:on={edition.effectiveId === selected?.effectiveId}
											aria-pressed={edition.effectiveId === selected?.effectiveId}
											onclick={() => openEntry(edition)}
										>
											{editionLabel(edition.systems)}
										</button>
									{/each}
								</div>
							{/if}
						{/snippet}
						{#snippet footer()}
							{#if selected && otherEdition && differences.length}
								<!-- what a player moving between tables watches for, read from the cells -->
								<p class="edition-differs">
									<b>
										{$_('compendium.differsIn', {
											values: { edition: editionLabel(otherEdition.systems) },
										})}
									</b>
									{differences.join(' · ')}
								</p>
							{/if}
							{#if graph && selected}
								<LinkedRows
									parent={selected}
									{graph}
									locale={contentLocale}
									onopen={(row) => openEntry(row, { follow: true })}
									onadd={addLinkedRow}
								/>
							{/if}
							{#if isHomebrew(selected)}
								<!-- your own row: manage it from the bottom of its article -->
								<div class="homebrew-actions">
									<button
										class="hb-btn"
										onclick={() =>
											selected && sayIfFails($_('app.actionFailed'), convertToDraft(selected))}
									>
										{$_('compendium.moveToDrafts')}
									</button>

									<button class="hb-btn danger" onclick={() => (confirmDelete = selected)}>
										{$_('compendium.deleteEntry')}
									</button>
								</div>
							{/if}
						{/snippet}
					</WikiDetail>
				{/if}
			</div>
		</div>
	</div>

	{#if confirmDelete}
		<ConfirmDialog
			ask={$_('compendium.deleteAsk')}
			title={localName(confirmDelete)}
			message={$_('compendium.deleteBody')}
			confirmLabel={$_('compendium.deleteConfirm')}
			danger
			onConfirm={() =>
				confirmDelete && sayIfFails($_('app.actionFailed'), deleteRow(confirmDelete))}
			onCancel={() => (confirmDelete = null)}
		/>
	{/if}

	{#if staleDrafts.length || unreadableDrafts.length}
		<SchemaDiscardDialog
			drafts={staleDrafts}
			unreadable={unreadableDrafts}
			onDiscard={() => sayIfFails($_('app.actionFailed'), discardStale())}
			onKeep={() => {
				staleDrafts = [];
				unreadableDrafts = [];
			}}
		/>
	{/if}

	{#if orphanQueue.length && orphanStart && graph}
		<OrphanDialog
			orphans={orphanQueue}
			startAt={orphanStart}
			{graph}
			onDone={(resume) => closeOrphans(resume)}
		/>
	{/if}
{/if}

<style>
	/* reuses the global .loading (centred + muted + padding); only adds the heading + width cap */
	.empty-content {
		max-width: 560px;
		margin-inline: auto;
	}
	.empty-content h2 {
		font-family: var(--font-display);
		font-size: var(--font-size-h5);
		color: var(--color-text);
		margin: 0 0 var(--space-3);
	}
	/* the row is the grid's one row; its chips lay out in the bar as if it were not there */
	.types-row {
		display: contents;
	}
	.types {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1-5);
		/* no page title — pull the type tabs up under the nav for max content room */
		margin: calc(-1 * var(--space-3)) 0 var(--space-3);
	}
	/* the chip's own colour, lighter in weight: a faded count failed contrast */
	.types .count {
		font-weight: 400;
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin-bottom: var(--space-3);
	}
	.dropdown-menu.wide {
		width: max(320px, 100%);
		max-width: 460px;
	}
	.dropdown-section {
		font-size: var(--font-size-micro);
		margin: var(--space-1-5) var(--space-1) var(--space-1);
	}
	.ddchips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
		padding: 0 var(--space-1);
	}
	.ddchips.scroll {
		max-height: 168px;
		overflow: auto;
	}
	/* On a narrow window a 320px menu opened by a button that sits half-way across the row runs off the
	   right edge. Anchoring to the controls ROW instead of to the button drops it straight down the
	   width of the row, which is the only width guaranteed to fit. */
	@media (--narrow-window) {
		.controls {
			position: relative;
		}
		.disclosure {
			position: static;
		}
		.dropdown-menu.wide {
			width: auto;
			inset-inline: 0;
		}
	}
	.ddclear {
		margin: var(--space-2) var(--space-1) var(--space-0-5);
		background: transparent;
		border: 0;
		color: var(--color-accent-bright);
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		cursor: pointer;
	}
	.homebrew-actions {
		display: flex;
		gap: var(--space-2-5);
		margin-top: var(--space-4-75);
		padding-top: var(--space-4);
		border-top: var(--border-thin) solid var(--color-border);
	}
	.lang-control {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin-inline-start: auto;
	}
	.lang-label {
		font-size: var(--font-size-micro);
	}
	/* both the back button and mode-picker summary use .pill-btn.accent for the crimson look; only
	   their right-alignment / marker-removal / open-state stay local */
	/* the player's own row, told apart from the shipped one it may stand beside */
	.homebrew-mark {
		flex: none;
		font-size: var(--font-size-micro);
		letter-spacing: 0.04em;
		color: var(--color-accent-bright);
		white-space: nowrap;
	}
	.article-tabs {
		margin-block-end: var(--space-2);
	}
	.edition-differs {
		margin: var(--space-4) 0 0;
		padding: var(--space-2) var(--space-3);
		border-inline-start: 3px solid var(--color-warning);
		background: var(--color-surface-2);
		border-radius: 0 var(--radius) var(--radius) 0;
		font-size: var(--font-size-sm);
	}
	.edition-differs b {
		color: var(--color-warning);
	}
	.back-to-browse {
		margin-inline-start: auto;
	}
	.mode-picker {
		margin-inline-start: auto;
		position: relative;
	}
	.mode-picker > summary {
		list-style: none;
	}
	.mode-picker > summary::-webkit-details-marker {
		display: none;
	}
	.mode-picker[open] > summary {
		background: var(--color-accent);
		color: var(--color-accent-text);
	}
	.mode-menu {
		position: absolute;
		inset-inline-end: 0;
		z-index: 20;
		margin-top: var(--space-1-5);
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 230px;
		padding: var(--space-1-5);
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-md);
		box-shadow: var(--shadow-2);
	}
	.mode-item {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 1px;
		text-align: start;
		padding: var(--space-2) var(--space-2-5);
		border: 0;
		border-radius: var(--radius);
		background: transparent;
		color: var(--color-text);
		cursor: pointer;
	}
	.mode-item:hover:not([aria-disabled='true']) {
		background: var(--color-surface-2);
	}
	.mode-item b {
		font-family: var(--font-display);
		font-size: var(--font-size-body);
	}
	.mode-item small {
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.mode-item[aria-disabled='true'] {
		opacity: 0.5;
		cursor: default;
	}
	.page {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
	}
	.results-pane {
		display: contents;
	}
	/* the pull under the nav is for a page that opens with the chips; here a button stands above them */
	.phone .types {
		margin-block-start: 0;
	}
	.types[hidden],
	.controls[hidden] {
		display: none;
	}
	.compact-controls {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-block-end: var(--space-2);
	}
	/* the right column's one box, which hands its whole cell on to what it holds */
	.entry-pane {
		display: grid;
		grid-template-rows: minmax(0, 1fr);
		min-width: 0;
		min-height: 0;
	}
	.two-column {
		display: grid;
		grid-template-columns: minmax(240px, 300px) 1fr;
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-lg);
		overflow: hidden;
		/* fills the remaining page height; each pane scrolls internally (min-height:0) */
		flex: 1;
		min-height: 0;
	}
	@media (max-width: 700px) {
		.two-column {
			grid-template-columns: 1fr;
			min-height: 480px;
		}
	}
	.entry-pane:has(> .trail-back) {
		grid-template-rows: auto minmax(0, 1fr);
	}
	.trail-back {
		justify-self: start;
		margin: var(--space-2) var(--space-3) 0;
	}
	.phone .two-column {
		grid-template-columns: minmax(0, 1fr);
		min-block-size: 0;
	}
	.phone:not(.reader) .entry-pane,
	.phone.reader .results-pane {
		display: none;
	}
	/* editor mode = BEFORE | AFTER inside the content cell (each panel scrolls independently) */
	.editor-2pane {
		display: grid;
		grid-template-columns: 1fr 1fr;
		min-height: 0;
		overflow: hidden;
	}
	.epane {
		overflow: auto;
		min-height: 0;
		padding: var(--space-4) var(--space-4-25);
	}
	.epane.before {
		border-inline-end: var(--border-thin) solid var(--color-border);
	}
	.epane-label {
		font-size: var(--font-size-micro);
		margin-bottom: var(--space-2-5);
	}
	.epane-label.edit {
		color: var(--color-accent-bright);
	}
	@media (max-width: 900px) {
		.editor-2pane {
			grid-template-columns: 1fr;
		}
		.epane.before {
			border-inline-end: 0;
			border-bottom: var(--border-thin) solid var(--color-border);
		}
	}
</style>
