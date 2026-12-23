<script lang="ts">
	// Roster (home) — the saved characters. Open one into Combat, delete, or create a new one.
	import { provenance } from '#lib/actions/provenance.ts';
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import DataFolderNotice from './DataFolderNotice.svelte';
	import Portrait from '#lib/components/Portrait.svelte';
	import NoCharacter from '#lib/components/NoCharacter.svelte';
	import CharacterTransferButtons from '#lib/components/CharacterTransferButtons.svelte';
	import { initialsOf } from '#lib/character/initials.ts';
	import RosterTables from './table/RosterTables.svelte';
	import { CONNECTION } from '#lib/table-link/types.ts';
	import { combat } from './combat/combat-view-model.svelte';
	import { TABLE_ROLE, table } from './table/table-view-model.svelte';
	import { app } from '#lib/stores/app.svelte.ts';
	import { isDemo } from '#lib/config/demo.ts';
	import { DEMO_ID } from '#lib/demo/sheet.ts';
	import { sanitizeHtml } from '#lib/content/markdown.ts';
	import { _ } from '#lib/i18n/index.ts';
	import {
		characterFileText,
		characters,
		duplicateCharacter,
		loadRoster,
		openCharacter,
		removeCharacter,
		renameCharacter,
	} from '#lib/character/store.svelte.ts';
	import { detailsMenu } from '#lib/actions/detailsMenu.ts';
	import { MAX_CHARACTER_LEVEL } from '#lib/build/rules.ts';
	import { takeFocus } from '#lib/actions/takeFocus.ts';
	import { downloadFile } from '#lib/util/download-file.ts';
	import { ROSTER_SORT, ROSTER_SORTS, rosterInOrder, type RosterSort } from './roster-order';
	import { listDrafts, deleteDraft, type DraftRecord } from '#lib/character/draft-repository.ts';
	import { getUserStorage } from '#lib/storage/provider.ts';
	import { systemShortLabel } from '#lib/rules/pipeline.ts';
	import { savedAgo } from '#lib/util/format.ts';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import { sayIfFails, toast } from '#lib/toast/toast.ts';

	const demo = isDemo();
	/** The character a player's seat sits as: the one open on the play screen, once let in. */
	const seatedId = $derived(
		table.role === TABLE_ROLE.player && table.connection === CONNECTION.connected
			? (combat.character?.id ?? null)
			: null,
	);

	let loading = $state(true);
	let error = $state('');
	// Unfinished builds live beside the finished ones: they are the same intention at an earlier
	// stage, and a separate page for them would be a place nobody visits.
	let drafts = $state<DraftRecord[]>([]);
	const reloadDrafts = async () => (drafts = await listDrafts(getUserStorage()));

	onMount(async () => {
		try {
			await loadRoster();
			await reloadDrafts();
		} catch (e) {
			error = (e as Error).message;
		}
		loading = false;
	});

	// Both deletions are irreversible and take everything with them — a character's folder holds the
	// sheet, the portrait, the roll log and every rotating backup — so each goes behind the same
	// confirm the compendium already puts in front of deleting one homebrew ROW.
	let confirming = $state<{
		ask: string;
		title: string;
		body: string;
		label: string;
		run: () => Promise<unknown>;
		/** Which card asked, so the focus can stay in the list once that card is gone. */
		card: number;
	} | null>(null);
	let list = $state<HTMLElement>();

	/** The card a press came from, counted among the list's cards. */
	const cardOf = (event: Event): number => {
		const item = event.currentTarget instanceof Element ? event.currentTarget.closest('li') : null;
		return item && list ? [...list.children].indexOf(item) : 0;
	};

	/** The card now standing where a removed one was — the next, else the new last — or, with the
	 *  list empty, the way to start one. */
	async function focusNear(card: number): Promise<void> {
		await tick();
		const opens = list ? [...list.querySelectorAll<HTMLElement>('.roster-open')] : [];
		const target =
			opens[Math.min(card, opens.length - 1)] ?? document.querySelector<HTMLElement>('.new-btn');
		target?.focus();
	}

	let query = $state('');
	let sort = $state<RosterSort>(ROSTER_SORT.recent);
	const shown = $derived(rosterInOrder(characters.roster, query, sort, app.recentCharacters));

	/** The card whose name is being typed over, and what is typed so far. */
	let renaming = $state<{ id: string; text: string } | null>(null);
	async function finishRename(): Promise<void> {
		const asked = renaming;
		renaming = null;
		const entry = asked && characters.roster.find((c) => c.id === asked.id);
		const name = asked?.text.trim();
		if (!asked || !entry || !name || name === entry.name) return;
		await renameCharacter(asked.id, name);
	}

	/** The card's ⋯ menu closes before its action runs, so a dialog or a field it opens takes over. */
	const closeMenu = (event: Event): void => {
		if (event.currentTarget instanceof Element)
			event.currentTarget.closest('details')?.removeAttribute('open');
	};

	async function exportOne(id: string, name: string): Promise<void> {
		downloadFile(`${name || id}.json`, await characterFileText(id));
	}

	async function discardDraft(guid: string) {
		await deleteDraft(getUserStorage(), guid);
		await reloadDrafts();
	}

	async function open(slug: string, name: string) {
		// a save that does not read stays on the roster and says so; Combat would otherwise fall back
		// to the demo or the first character, and the player would be playing somebody else
		if (!(await openCharacter(slug))) {
			toast($_('roster.cannotOpen', { values: { name } }), {
				description: $_('roster.cannotOpenBody'),
			});

			return;
		}
		void goto(resolve(`combat`));
	}
</script>

<svelte:head><title>{$_('nav.roster')} — Charnik</title></svelte:head>

<section class="page">
	{#if app.dataFolderNotice}<DataFolderNotice folder={app.dataFolderNotice} />{/if}
	<div class="head">
		<div>
			<p class="eyebrow">{$_('app.tagline')}</p>
			<h1>{$_('nav.roster')}</h1>
		</div>
		<a class="new-btn" href={resolve('build')}>{$_('roster.newCharacter')}</a>
	</div>

	{#if demo}
		<aside class="demobanner">
			<div class="db-badge">{$_('demo.badge')}</div>
			<h2 class="db-title">{$_('demo.title')}</h2>
			<!-- i18n string carries <b> emphasis; sanitized anyway, so markup in a catalog is never
			     trusted on the strength of where it was built. -->
			<!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitizeHtml on the same value -->
			<p class="db-body">{@html sanitizeHtml($_('demo.body'))}</p>
			<a
				class="db-download"
				href="https://github.com/FernDragonborn/charnik/releases"
				target="_blank"
				rel="noopener noreferrer"
			>
				{$_('demo.download')}
			</a>
		</aside>
	{/if}

	{#if loading}
		<p class="muted">{$_('roster.loading')}</p>
	{:else if error}
		<p class="roster-error">{$_('roster.storageError')} {error}</p>
	{:else if characters.roster.length === 0 && drafts.length === 0}
		<NoCharacter body={$_('roster.empty')} />
	{:else}
		{#if characters.roster.length}
			<div class="roster-tools">
				<input
					class="text-field roster-search"
					type="search"
					bind:value={query}
					placeholder={$_('roster.search')}
					aria-label={$_('roster.search')}
				/>
				<details class="disclosure roster-sort" use:detailsMenu>
					<summary class="pill-btn">
						{$_('roster.sortBy')} · <b>{$_(`roster.sort.${sort}`)}</b>
					</summary>
					<div class="dropdown-menu">
						{#each ROSTER_SORTS as option (option)}
							<button
								class="dropdown-option"
								class:on={sort === option}
								aria-pressed={sort === option}
								onclick={(event) => {
									sort = option;
									closeMenu(event);
								}}
							>
								{$_(`roster.sort.${option}`)}
							</button>
						{/each}
					</div>
				</details>
			</div>
		{/if}
		{#if query && !shown.length}<p class="muted">{$_('roster.noMatch')}</p>{/if}
		<ul class="list" bind:this={list}>
			<!-- An unfinished character uses the same card; clicking it resumes the build. -->
			{#each drafts as d (d.guid)}
				<li class="card roster-card is-draft">
					<a class="roster-open" href={resolve(`build?draft=${d.guid}`)}>
						<span class="roster-name">
							{d.summary.name || $_('roster.draftUnnamed')}
							<span class="roster-tag">{$_('roster.draft')}</span>
						</span>
						<span class="roster-subtitle">
							{d.summary.classes || $_('roster.draftNoClass')}
							<span class="sysbadge">{systemShortLabel(d.summary.system)}</span>
							<!-- two drafts of one name are told apart by when they were left -->
							<span>{savedAgo(d.savedAt, $_)}</span>
						</span>
					</a>
					<button
						class="roster-delete"
						use:provenance={$_('roster.discardDraft', {
							values: { name: d.summary.name || $_('roster.draftUnnamed') },
						})}
						aria-label={$_('roster.discardDraft', {
							values: { name: d.summary.name || $_('roster.draftUnnamed') },
						})}
						onclick={(event) => {
							const name = d.summary.name || $_('roster.draftUnnamed');
							confirming = {
								ask: $_('roster.discardDraftAsk'),
								title: name,
								body: $_('roster.discardDraftBody'),
								label: $_('roster.discardDraftConfirm'),
								run: () => discardDraft(d.guid),
								card: cardOf(event),
							};
						}}
					>
						<Icon name="x" />
					</button>
				</li>
			{/each}
			{#each shown as c (c.id)}
				<li class="card roster-card">
					<span class="roster-portrait" aria-hidden="true">
						{#if c.photo}
							<Portrait source={{ kind: 'stored', id: c.id, name: c.photo }} size={52} />
						{:else}
							{initialsOf(c.name)}
						{/if}
						{#if c.id === seatedId}
							<span
								class="roster-seat"
								use:provenance={table.seatTableName
									? $_('table.roster.seatedAtName', { values: { name: table.seatTableName } })
									: $_('table.roster.seatedAt')}
							>
								<Icon name="users" size={12} />
							</span>
						{/if}
					</span>
					{#if renaming?.id === c.id}
						<form
							class="roster-open"
							onsubmit={(event) => {
								event.preventDefault();
								sayIfFails($_('app.actionFailed'), finishRename());
							}}
						>
							<input
								class="text-field roster-rename"
								bind:value={renaming.text}
								aria-label={$_('roster.renameField', { values: { name: c.name } })}
								use:takeFocus
								onblur={() => sayIfFails($_('app.actionFailed'), finishRename())}
								onkeydown={(event) => {
									if (event.code === 'Escape') {
										event.preventDefault();
										renaming = null;
									}
								}}
							/>
						</form>
					{:else}
						<button class="roster-open" onclick={() => open(c.id, c.name)}>
							<span class="roster-name">
								{c.name}{#if c.id === DEMO_ID}
									<span class="roster-tag">{$_('roster.demoTag')}</span>{/if}
							</span>
							<span class="roster-subtitle">
								{c.classes || $_('roster.level', { values: { level: c.level } })}
								{#if c.system}<span class="sysbadge">{systemShortLabel(c.system)}</span>{/if}
								{#if c.error}<span class="roster-error">
										<Icon name="triangle-alert" size={13} />
										{c.error}
									</span>{/if}
							</span>
						</button>
					{/if}
					<a
						class="roster-delete"
						href={resolve(`build?edit=${c.id}`)}
						use:provenance={$_('roster.edit', { values: { name: c.name } })}
						aria-label={$_('roster.edit', { values: { name: c.name } })}
					>
						<Icon name="pencil" />
					</a>
					<details class="disclosure roster-menu" use:detailsMenu>
						<summary
							class="roster-delete"
							use:provenance={$_('roster.actions', { values: { name: c.name } })}
							aria-label={$_('roster.actions', { values: { name: c.name } })}
						>
							<Icon name="ellipsis" />
						</summary>
						<div class="dropdown-menu">
							{#if !c.error && c.level > 0 && c.level < MAX_CHARACTER_LEVEL}
								<a class="dropdown-option" href={resolve(`build?levelup=${c.id}`)}>
									{$_('combat.hero.levelUpTo', { values: { level: c.level + 1 } })}
								</a>
							{/if}
							<button
								class="dropdown-option"
								onclick={(event) => {
									closeMenu(event);
									renaming = { id: c.id, text: c.name };
								}}
							>
								{$_('roster.rename')}
							</button>
							<button
								class="dropdown-option"
								onclick={(event) => {
									closeMenu(event);
									sayIfFails($_('app.actionFailed'), duplicateCharacter(c.id));
								}}
							>
								{$_('roster.duplicate')}
							</button>
							<button
								class="dropdown-option"
								onclick={(event) => {
									closeMenu(event);
									sayIfFails($_('app.actionFailed'), exportOne(c.id, c.name));
								}}
							>
								{$_('roster.exportOne')}
							</button>
							<button
								class="dropdown-option danger"
								onclick={(event) => {
									closeMenu(event);
									confirming = {
										ask: $_('roster.deleteAsk'),
										title: c.name,
										body: $_('roster.deleteBody'),
										label: $_('roster.deleteConfirm'),
										run: () => removeCharacter(c.id),
										card: cardOf(event),
									};
								}}
							>
								{$_('roster.deleteOption')}
							</button>
						</div>
					</details>
				</li>
			{/each}
		</ul>
	{/if}
	{#if !loading && !error}
		<!-- on the web the browser is the only copy, so the way out stands where the characters are -->
		<footer class="roster-transfer">
			<span class="muted">
				{$_('settings.transfer.count', { values: { count: characters.roster.length } })}
			</span>
			<CharacterTransferButtons />
		</footer>
	{/if}

	{#if table.available}<RosterTables />{/if}

	{#if confirming}
		<ConfirmDialog
			ask={confirming.ask}
			title={confirming.title}
			message={confirming.body}
			confirmLabel={confirming.label}
			danger
			onConfirm={() => {
				const asked = confirming;
				confirming = null;
				if (asked)
					sayIfFails(
						$_('app.actionFailed'),
						asked.run().then(() => focusNear(asked.card)),
					);
			}}
			onCancel={() => (confirming = null)}
		/>
	{/if}
</section>

<style>
	.roster-transfer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: var(--space-2);
		margin-top: var(--space-3);
	}
	.roster-transfer .muted {
		margin-inline-end: auto;
		font-size: var(--font-size-sm);
	}
	.demobanner {
		display: block;
		margin: var(--space-1) 0 var(--space-4-75);
		padding: var(--space-4-25) var(--space-4-75);
		border: var(--border-thin) solid var(--color-accent);
		border-inline-start-width: 5px;
		border-radius: var(--radius-md);
		background: var(--color-accent-soft, var(--color-surface));
	}
	.db-badge {
		display: inline-block;
		font-family: var(--font-mono);
		text-transform: uppercase;
		letter-spacing: var(--tracking-label);
		font-size: var(--font-size-xs);
		font-weight: 700;
		color: var(--color-accent-bright);
		border: var(--border-thin) solid var(--color-accent);
		border-radius: var(--radius-full);
		padding: var(--space-1) var(--space-2-5);
		margin-bottom: var(--space-2-5);
	}
	.db-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-h5);
		margin: 0 0 var(--space-1-5);
		color: var(--color-text);
	}
	.db-body {
		margin: 0;
		font-size: var(--font-size-body);
		line-height: 1.55;
		color: var(--color-text-muted);
	}
	.db-download {
		display: inline-block;
		margin-top: var(--space-3-5);
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-body);
		text-decoration: none;
		color: var(--color-accent-text);
		background: var(--color-accent-deep);
		border: var(--border-thin) solid var(--color-accent-deep);
		border-radius: var(--radius);
		padding: var(--space-2) var(--space-4);
	}
	.db-download:hover {
		filter: brightness(1.08);
	}
	.head {
		display: flex;
		/* wraps rather than breaking at a threshold: the title is a translated word beside a
		   nowrap button, so where the pair stops fitting is a property of the locale, not of a width
		   we could name ("+ Новий персонаж" runs 18px over a 393px phone where English clears it) */
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: flex-end;
		gap: var(--space-3);
		margin-bottom: var(--space-4-25);
	}
	.page :global(h1) {
		font-family: var(--font-display);
		font-size: var(--font-size-2xl);
		margin: var(--space-1) 0 0;
	}
	.eyebrow {
		font-family: var(--font-mono);
		text-transform: uppercase;
		letter-spacing: var(--tracking-label);
		font-size: var(--font-size-xs);
		color: var(--color-accent);
		margin: 0;
	}
	.new-btn {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-sm);
		text-decoration: none;
		background: var(--color-accent-deep);
		border: var(--border-thin) solid var(--color-accent-deep);
		color: var(--color-accent-text);
		border-radius: var(--radius);
		padding: var(--space-2) var(--space-4);
		white-space: nowrap;
	}
	.muted {
		color: var(--color-text-muted);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
		gap: var(--space-2-5);
	}
	/* no overflow clip: the ⋯ menu hangs past the card's edge; the portrait rounds its own corners */
	.roster-card {
		display: flex;
		align-items: stretch;
		gap: 0;
		padding: 0;
	}
	/* the face first: a character is recognised by it before the name is read */
	.roster-portrait {
		position: relative;
		border-start-start-radius: inherit;
		border-end-start-radius: inherit;
		flex: none;
		width: 76px;
		display: grid;
		place-items: center;
		background: var(--color-bg);
		border-inline-end: var(--border-thin) solid var(--color-border);
		color: var(--color-text-muted);
		font: 700 var(--font-size-lg) var(--font-display);
		letter-spacing: var(--tracking-label);
	}
	/* seated at a table: a badge on the face, so the card keeps its height */
	.roster-seat {
		position: absolute;
		inset-block-end: var(--space-1-5);
		inset-inline-end: var(--space-1-5);
		display: grid;
		place-items: center;
		width: var(--size-5);
		height: var(--size-5);
		border-radius: var(--radius-full);
		background: var(--color-good);
		color: var(--color-bg);
	}
	.roster-open {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		text-align: start;
		background: transparent;
		border: 0;
		color: var(--color-text);
		padding: var(--space-3-5) var(--space-4);
		cursor: pointer;
		text-decoration: none;
	}
	/* The draft label names unfinished work; its muted card stays the same shape as a character. */
	.roster-card.is-draft {
		border-color: var(--color-border-strong);
		background: transparent;
	}
	.roster-card.is-draft .roster-name {
		color: var(--color-text-muted);
	}
	/* a card's kind said in words: an unfinished draft, the demo character */
	.roster-tag {
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		text-transform: uppercase;
		letter-spacing: var(--tracking-label);
		color: var(--color-accent-bright);
		border: var(--border-thin) solid var(--color-accent-deep);
		border-radius: var(--radius-full);
		padding: 1px var(--space-1-5);
		white-space: nowrap;
	}
	/* the card is one thing to the eye, face included, so the focus ring goes round all of it rather
	   than round the button that fills the part beside the face */
	.roster-open:focus-visible {
		outline: none;
	}
	.roster-card:has(> .roster-open:focus-visible) {
		outline: var(--focus-ring);
		outline-offset: var(--focus-offset);
	}
	.roster-open:hover {
		background: var(--color-surface-2);
	}
	/* the tag sits beside the name, or whole on the next line where the card is narrow */
	.roster-name {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-1-5);
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-md);
	}
	.roster-subtitle {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
		text-transform: capitalize;
	}
	.sysbadge {
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-sm);
		padding: 1px var(--space-1-5);
		text-transform: none;
	}
	.roster-error {
		color: var(--color-accent-bright);
	}
	.roster-delete {
		flex: none;
		display: flex;
		align-items: center;
		background: transparent;
		border: 0;
		border-inline-start: var(--border-thin) solid var(--color-border);
		color: var(--color-border-strong);
		cursor: pointer;
		padding: 0 var(--space-3-5);
		font-size: var(--font-size-sm);
	}
	.roster-menu {
		display: flex;
	}
	.roster-menu a {
		box-sizing: border-box;
		text-decoration: none;
	}
	.roster-menu summary {
		cursor: pointer;
	}
	/* both menus open from their end edge, toward the page: the sort sits at the end of the toolbar's
	   line (on a phone the toolbar wraps it onto its own), so a menu hung from its start ran past
	   the screen */
	.roster-menu .dropdown-menu,
	.roster-sort .dropdown-menu {
		inset-inline: auto 0;
	}
	.roster-sort {
		margin-inline-start: auto;
	}
	.dropdown-option.danger {
		color: var(--color-danger);
	}
	.roster-tools {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
		margin-bottom: var(--space-3);
	}
	.roster-search,
	.roster-rename {
		padding: var(--space-1-5) var(--space-2-5);
		font: inherit;
		font-size: var(--font-size-sm);
	}
	.roster-search {
		flex: 1 1 14rem;
		max-width: 24rem;
	}
	.roster-rename {
		width: 100%;
		font-family: var(--font-display);
	}
	.roster-delete:hover {
		color: var(--color-accent-bright);
		background: var(--color-surface-2);
	}
</style>
