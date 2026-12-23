<script lang="ts">
	import { REVEAL_ROW } from '#lib/combat/reveal-row.ts';
	import { tick } from 'svelte';
	import { focusBack } from '#lib/stores/input-modality.svelte.ts';
	// Ctrl/Cmd+K command + global content search. Pages navigate via the router; content is
	// fuzzy-searched (name + article text) over the reactive content store and opens the entry
	// in the compendium (deep-link route). Search core lives in #lib/content/search.
	import { foldForSearch } from '#lib/util/search-fold.ts';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { BASE_PATH } from '#lib/config/base-path.ts';
	import { compendiumEntryPath } from '#lib/content/detail.ts';
	import { HOMEBREW_SOURCE } from '#lib/content/homebrew.ts';
	import { SYSTEMS } from '#lib/rules/pipeline.ts';
	import { titleCase } from '#lib/util/format.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { PALETTE_SCOPE, ui } from '#lib/stores/ui.svelte.ts';
	import { characters, ensureActiveCharacter } from '#lib/character/store.svelte.ts';
	import { ownedRowRefs } from '#lib/character/owned-rows.ts';
	import { localizedName } from '#lib/content/detail.ts';
	import { FOCUSABLE } from '#lib/actions/trapFocus.ts';
	import { content, loadContentStore } from '#lib/content/store.svelte.ts';
	import { overrides } from '#lib/content/overrides.svelte.ts';
	import {
		makeNameIndex,
		makeTextIndex,
		mostlyUnnamedIn,
		searchContent,
	} from '#lib/content/search.ts';
	import { isRowActive } from '#lib/content/sources.svelte.ts';

	interface PageItem {
		kind: 'page';
		key: string;
		label: string;
		shortcut: string;
		/** Already resolved: `resolve` checks each route where it is named. */
		href: string;
	}
	interface ContentItem {
		kind: 'content';
		key: string;
		type: string;
		source: string;
		slug: string;
		label: string;
		snippet: string;
		systems: string[];
		/** Its whole name was typed: it stands above every group. */
		exact?: boolean;
		/** A row the open character has: running it goes to that row on the play sheet. */
		own?: boolean;
	}
	type Item = PageItem | ContentItem;

	const COMMANDS = [
		{ key: 'roster', labelKey: 'nav.roster', href: resolve('') },
		{ key: 'combat', labelKey: 'nav.combat', href: resolve('combat') },
		{ key: 'compendium', labelKey: 'nav.compendium', href: resolve('compendium') },
		{ key: 'settings', labelKey: 'nav.settings', href: resolve('settings') },
	].map((command, index) => ({
		...command,
		code: `Digit${index + 1}`,
		// Ctrl on a Mac too: Cmd+Shift+3 and 4 are its screenshots
		shortcut: `Ctrl+Shift+${index + 1}`,
	}));

	// Visibility lives in the shared ui store so the header search chip can open the same palette.
	let query = $state('');
	let active = $state(0);
	let inputEl = $state<HTMLInputElement | null>(null);
	let restoreEl: HTMLElement | null = null;

	// name index rebuilds on content change; text index on content OR locale change (edition is
	// a post-filter, never a rebuild). Both derived from the reactive store.
	// Neither is built before the palette opens: they are over every article, and a page's first load
	// has no use for them.
	const nameIndex = $derived(content.graph ? makeNameIndex(content.graph) : null);
	// …and on the player's own words: a rewritten description that the palette cannot find is a
	// rewrite that was thrown away. `overrides.guid` is the rebuild trigger.
	const textIndex = $derived.by(() => {
		void overrides.guid;
		return content.graph
			? makeTextIndex(content.graph, app.activeLocale, (id, locale) =>
					overrides.textFor(id, locale),
				)
			: null;
	});

	const characterScope = $derived(ui.commandPaletteScope === PALETTE_SCOPE.character);
	const ownedItems = $derived.by<ContentItem[]>(() => {
		const character = characters.active;
		const graph = content.graph;
		if (!characterScope || !character || !graph) return [];
		const wanted = foldForSearch(query.trim());
		return ownedRowRefs(character, graph).flatMap((ref) => {
			const row = graph.get(ref);
			if (!row) return [];
			const label = localizedName(row, app.activeLocale);
			if (!foldForSearch(label).includes(wanted)) return [];
			return [
				{
					kind: 'content',
					key: ref,
					type: row.type,
					source: row.source,
					slug: row.id,
					label,
					snippet: '',
					systems: row.systems,
					own: true,
				},
			];
		});
	});

	const pages = $derived<PageItem[]>(
		characterScope
			? []
			: COMMANDS.filter((c) =>
					foldForSearch($_(c.labelKey)).includes(foldForSearch(query.trim())),
				).map((c) => ({
					kind: 'page',
					key: c.key,
					label: $_(c.labelKey),
					shortcut: c.shortcut,
					href: c.href,
				})),
	);

	const contentItems = $derived<ContentItem[]>(
		characterScope
			? ownedItems
			: nameIndex && textIndex
				? searchContent(nameIndex, textIndex, query, {
						editions: app.activeEditions,
						locale: app.activeLocale,
					}) // B5: two-dimensional source filter — hide rows from a disabled file/source or the
						// losing side of a resolved collision, same as the compendium/builders. Results are
						// ≤ limit, so resolving each back to its row via the graph is cheap.
						.filter((r) => {
							const row = content.graph?.get(r.effectiveId);
							return row ? isRowActive(row) : true;
						})
						.map((r) => ({
							kind: 'content',
							key: r.effectiveId,
							type: r.type,
							source: r.source,
							slug: r.id,
							label: r.name,
							snippet: r.snippet,
							systems: r.systems,
							exact: r.exact,
						}))
				: [],
	);

	// ranked results mix their types; each type is one group, in the order its best match ranks, so a
	// heading is never said twice. `sort` is stable: the rank holds inside a group.
	// an article found in both editions is one result, at its best rank, saying both editions; it
	// opens the edition that ranked first, and its article switches (`internals/content.md` ▸ One article, two editions).
	// The player's own fork stays a result of its own.
	const foldedContent = $derived.by(() => {
		const byArticle = new Map<string, ContentItem>();
		const out: ContentItem[] = [];
		for (const it of contentItems) {
			const key = `${it.type}:${it.slug}`;
			const held = it.source === HOMEBREW_SOURCE ? undefined : byArticle.get(key);
			if (held) {
				const both = new Set([...held.systems, ...it.systems]);
				held.systems = SYSTEMS.filter((system) => both.has(system));
				continue;
			}
			const own = { ...it, systems: [...it.systems] };
			if (it.source !== HOMEBREW_SOURCE) byArticle.set(key, own);
			out.push(own);
		}
		return out;
	});
	const groupedContent = $derived.by(() => {
		const firstAt = new Map<string, number>();
		const place = (it: ContentItem) => (it.exact ? -1 : (firstAt.get(it.type) ?? 0));
		for (const it of foldedContent) if (!firstAt.has(it.type)) firstAt.set(it.type, firstAt.size);
		return [...foldedContent].sort((a, b) => place(a) - place(b));
	});
	const items = $derived<Item[]>([...pages, ...groupedContent]);
	const typeName = (t: string) => $_(`contentType.${t}`, { default: titleCase(t) });
	// header shown before the first item of each group (Pages, then each content type)
	const groupOf = (it: Item): string => {
		if (it.kind === 'page') return $_('nav.pages');
		return it.exact ? $_('command.exact') : typeName(it.type);
	};
	const searched = $derived(!characterScope && query.trim().length > 1);
	const emptyHint = $derived(
		content.graph && mostlyUnnamedIn(content.graph.rows, app.activeLocale)
			? 'app.noMatchesTryEnglish'
			: 'app.noMatchesTryPart',
	);

	function closePalette() {
		ui.commandPaletteOpen = false;
	}
	function run(it: Item | undefined) {
		if (!it) return;
		closePalette();

		// the element the palette opened from belongs to the page being left: the focus starts the new
		// one at its content instead of falling to the document
		const to =
			it.kind === 'page' ? it.href : compendiumEntryPath(BASE_PATH, it.type, it.source, it.slug);
		if (it.kind === 'content' && it.own) {
			void goto(resolve('combat')).then(async () => {
				if (!(await focusSheetRow(it.key))) void goto(to);
			});
			return;
		}
		void goto(to).then(() => document.getElementById('main')?.focus({ preventScroll: true }));
	}

	/** The play sheet mounts its panels after its character loads, so the row is waited for; one a
	 *  hidden panel or a folded group holds never appears, and the article opens instead. */
	async function focusSheetRow(ref: string): Promise<boolean> {
		const selector = `[data-ref="${CSS.escape(ref)}"]`;
		for (let tries = 0; tries < 40; tries++) {
			const row = document.querySelector<HTMLElement>(selector);
			if (row) {
				// a list folded over this row opens for it
				row.dispatchEvent(new CustomEvent(REVEAL_ROW, { bubbles: true }));
				await tick();
				row.scrollIntoView({ block: 'center' });
				(row.querySelector<HTMLElement>(FOCUSABLE) ?? row).focus({ preventScroll: true });
				return true;
			}
			await new Promise((settle) => setTimeout(settle, 50));
		}
		return false;
	}

	function onWindowKeydown(e: KeyboardEvent) {
		// physical key (e.code) so Ctrl+K fires on any layout (Cyrillic etc.)
		if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey) return;
		if (e.code === 'KeyK') {
			e.preventDefault();
			const scope = e.shiftKey ? PALETTE_SCOPE.character : PALETTE_SCOPE.everything;
			// the other key while open switches what is searched rather than closing
			ui.commandPaletteOpen = !(ui.commandPaletteOpen && ui.commandPaletteScope === scope);
			ui.commandPaletteScope = scope;
			return;
		}
		const view = COMMANDS.find((command) => command.code === e.code);
		if (view && e.shiftKey) {
			e.preventDefault();
			closePalette();
			void goto(view.href).then(() =>
				document.getElementById('main')?.focus({ preventScroll: true }),
			);
		}
	}
	function onPaletteKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			closePalette();
		} else if (e.key === 'ArrowDown') {
			e.preventDefault();
			active = (active + 1) % Math.max(items.length, 1);
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			active = (active - 1 + items.length) % Math.max(items.length, 1);
		} else if (e.key === 'Enter') {
			e.preventDefault();
			run(items[active]);
		}
	}

	$effect(() => {
		if (ui.commandPaletteOpen && active >= items.length) active = 0;
	});
	// Rising/falling-edge setup so opening via EITHER the shortcut or the header chip runs the same
	// prep (fresh query, remember focus, warm the content store) and closing restores focus.
	let wasOpen = false;
	$effect(() => {
		const isOpen = ui.commandPaletteOpen;
		if (isOpen && !wasOpen) {
			restoreEl = document.activeElement as HTMLElement;
			query = '';
			active = 0;
			void loadContentStore();
			if (ui.commandPaletteScope === PALETTE_SCOPE.character) void ensureActiveCharacter();
		} else if (!isOpen && wasOpen) {
			focusBack(restoreEl);
		}
		wasOpen = isOpen;
	});
	// after the effect above, which reads who holds the focus before the field takes it
	$effect(() => {
		if (ui.commandPaletteOpen) inputEl?.focus();
	});
</script>

<svelte:window onkeydown={onWindowKeydown} />

{#if ui.commandPaletteOpen}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="backdrop" onclick={closePalette}></div>
	<div
		class="palette"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		aria-label={$_('nav.openCommandPalette')}
		onkeydown={onPaletteKeydown}
	>
		<input
			bind:this={inputEl}
			bind:value={query}
			class="input"
			type="text"
			role="combobox"
			aria-expanded="true"
			aria-controls="cmd-list"
			aria-activedescendant={items[active] ? `cmd-${items[active]?.key}` : undefined}
			placeholder={$_(characterScope ? 'command.placeholderCharacter' : 'command.placeholder', {
				values: { name: characters.active?.build.name ?? '' },
			})}
			autocomplete="off"
		/>
		<ul id="cmd-list" class="list" role="listbox" tabindex="-1">
			{#each items as it, i (it.key)}
				{@const prev = items[i - 1]}
				{#if i === 0 || (prev && groupOf(prev) !== groupOf(it))}
					<li class="group eyebrow" role="presentation">{groupOf(it)}</li>
				{/if}
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<li
					id="cmd-{it.key}"
					role="option"
					aria-selected={i === active}
					class="item"
					class:active={i === active}
					onmousemove={() => (active = i)}
					onclick={() => run(it)}
				>
					{#if it.kind === 'content'}
						<span class="type-badge">{typeName(it.type)}</span>
						<span class="item-text">
							<span class="item-name">{it.label}</span>
							{#if it.snippet}<span class="item-snippet">{it.snippet}</span>{/if}
						</span>
						{#if app.activeEditions.length > 1}<span class="item-edition">
								{it.systems.join(' · ')}
							</span>{/if}
					{:else}
						<span class="item-name">{it.label}</span>
						<kbd class="menu-shortcut">{it.shortcut}</kbd>
					{/if}
				</li>
			{:else}
				<li class="empty">
					{$_('command.empty')}
					{#if searched}<span>{$_(emptyHint)}</span>{/if}
				</li>
			{/each}
		</ul>
	</div>
{/if}

<style>
	/* a key chord is no hint where there are no keys: a phone or a tablet with nothing but a finger */
	@media not (any-pointer: fine) {
		.menu-shortcut {
			display: none;
		}
	}
	.backdrop {
		position: fixed;
		inset: 0;
		background: var(--color-overlay);
		z-index: 50;
	}
	.palette {
		position: fixed;
		top: 12vh;
		left: 50%;
		transform: translateX(-50%);
		width: min(600px, calc(100vw - 2 * var(--space-4)));
		z-index: 51;
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-lg);
		box-shadow: var(--shadow-2);
		overflow: hidden;
	}
	.input {
		width: 100%;
		border: 0;
		border-bottom: var(--border-thin) solid var(--color-border);
		background: transparent;
		padding: var(--space-4);
		font-size: var(--font-size-lg);
		color: var(--color-text);
		outline: none;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: var(--space-1);
		max-height: 56vh;
		overflow: auto;
	}
	.group {
		font-size: var(--font-size-micro);
		padding: var(--space-2) var(--space-2-5) var(--space-1);
	}
	.item {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-sm);
		cursor: pointer;
	}
	.item.active {
		background: var(--color-surface-2);
	}
	.item-name {
		font-family: var(--font-display);
		font-weight: 600;
	}
	.item.active .item-name {
		color: var(--color-accent-bright);
	}
	.type-badge {
		flex: none;
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--color-text-muted);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-sm);
		padding: var(--space-0-5) var(--space-1-5);
	}
	.item-text {
		min-width: 0;
		flex: 1;
		display: flex;
		flex-direction: column;
	}
	.item-snippet {
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.item-edition {
		flex: none;
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
	}
	.empty {
		padding: var(--space-3);
		color: var(--color-text-muted);
	}
</style>
