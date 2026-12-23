<script lang="ts">
	// An installed pack on its row in the list of books: its own actions behind ⋯, and under the row
	// whatever is waiting for an answer — an update, a new folder name, a removal.
	import { tick, type Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { detailsMenu } from '#lib/actions/detailsMenu.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { submitOnEnter } from '#lib/actions/submitOnEnter.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { toast, sayIfFails } from '#lib/toast/toast.ts';
	import {
		bundledPacks,
		packConfig,
		setPinned,
		type PackEntry,
	} from '#lib/content/packs.svelte.ts';
	import { content } from '#lib/content/store.svelte.ts';
	import { FILE_CHANGE } from '#lib/content/remote/diff.ts';
	import { renamePack, uninstallPack } from '#lib/content/remote/pack-lifecycle.ts';
	import type { RollbackMode } from '#lib/content/remote/rollback.ts';
	import {
		applyUpdate,
		checkNow,
		undoUpdate,
		updates,
	} from '#lib/content/remote/updates.svelte.ts';
	import { packsOnDisk, rereadAfterPackChange } from './packs-on-disk.svelte.ts';
	import PackTranslationBackups from './PackTranslationBackups.svelte';
	import PackUndoDialog from './PackUndoDialog.svelte';

	let {
		pack,
		entry,
		expanded,
		head,
	}: {
		pack: string;
		entry: PackEntry;
		/** the row is open: where the pack comes from is said too */
		expanded: boolean;
		/** the row itself, which places the menu it is handed */
		head: Snippet<[Snippet]>;
	} = $props();

	const ASKING = { nothing: 'nothing', rename: 'rename', uninstall: 'uninstall' } as const;
	/** What the row waits for an answer to; one question at a time. */
	let asking = $state<(typeof ASKING)[keyof typeof ASKING]>(ASKING.nothing);
	let newName = $state('');
	/** The apply stopped to show rows that would vanish; a second button accepts them. */
	let askingForRemovals = $state(false);
	/** "Undo this update" is asking what becomes of the changes made since. */
	let undoing = $state(false);
	let menuOpen = $state(false);
	let menuButton = $state<HTMLElement>();
	let nameField = $state<HTMLInputElement>();

	const pending = $derived(updates.pending[pack]);
	const backups = $derived(
		packsOnDisk.backups.filter((backup) => backup.packs[pack] !== undefined),
	);
	const lastChecked = $derived(packConfig.repos[entry.repo]?.lastCheckedAt);

	/** A click's disk work, said if it fails — the disk is where these go wrong (full, locked,
	 *  gone), and a rejected promise in an `onclick` only resets the button. */
	const act = (work: () => Promise<unknown>) => sayIfFails($_('app.actionFailed'), work());

	async function choose(action: () => void) {
		menuOpen = false;
		action();
		await tick();
		// the pressed entry is hidden with its menu, so the focus goes to what it opened
		(nameField ?? menuButton)?.focus();
	}

	async function confirmRename() {
		asking = ASKING.nothing;
		if (await renamePack(pack, newName)) await rereadAfterPackChange();
	}

	/** A row that finds something says so by itself; finding nothing has to be said. */
	async function check() {
		await checkNow({ manual: true, repo: entry.repo });
		if (!updates.pending[pack] && updates.errors.length === 0)
			toast.success($_('settings.packs.upToDate', { values: { pack } }));
	}

	function undo(mode: RollbackMode) {
		undoing = false;
		act(async () => {
			const rolled = await undoUpdate(pack, mode);
			if (rolled)
				toast.success(
					rolled.backupDir
						? $_('settings.packs.undoDoneBackup', { values: { pack, folder: rolled.backupDir } })
						: $_('settings.packs.undoDone', { values: { pack } }),
				);
			await rereadAfterPackChange();
		});
	}

	/** Files this update would write / preserve / delete, as a count per kind. */
	function counts(changes: { kind: string }[]) {
		return {
			write: changes.filter((c) => c.kind === FILE_CHANGE.added || c.kind === FILE_CHANGE.changed)
				.length,
			preserved: changes.filter((c) => c.kind === FILE_CHANGE.preserved).length,
			removed: changes.filter((c) => c.kind === FILE_CHANGE.removed).length,
		};
	}

	/** How much of the loaded content this pack IS. Deleting the shipped SRD is allowed — it is a pack
	 *  like any other — but "you are about to remove 1,842 of your 2,010 entries" is the honest way to
	 *  say "nothing will work without this", and it needs no special case to say it. */
	const entriesFrom = (pack: string): number =>
		content.graph?.rows.filter((row) => row.root === `content/${pack}`).length ?? 0;
</script>

{#snippet menu()}
	<details class="disclosure pack-menu" bind:open={menuOpen} use:detailsMenu>
		<summary
			bind:this={menuButton}
			class="icon-btn"
			use:provenance={$_('settings.packs.actions', { values: { pack } })}
			aria-label={$_('settings.packs.actions', { values: { pack } })}
		>
			<Icon name="ellipsis" />
		</summary>
		<div class="dropdown-menu">
			<button class="dropdown-option" onclick={() => choose(() => act(check))}>
				{$_('settings.packs.checkThis')}
			</button>
			<button
				class="dropdown-option"
				onclick={() => choose(() => setPinned(pack, entry.pinned !== true))}
			>
				{entry.pinned ? $_('settings.packs.unpin') : $_('settings.packs.pin')}
			</button>
			<!-- The swap keeps ONE previous copy beside the pack, so this is "put back what I had before
			     the last update" — the only way back once an update is in, since a pin only prevents. -->
			{#if packsOnDisk.rollbackable.includes(pack)}
				<button class="dropdown-option" onclick={() => choose(() => (undoing = true))}>
					{$_('settings.packs.undo')}
				</button>
			{/if}
			<!-- not offered for a pack the app ships: its folder is how the seed finds it and how "you
			     deleted it, want it back?" knows what to put where -->
			{#if !bundledPacks.packs.includes(pack)}
				<button
					class="dropdown-option"
					onclick={() =>
						choose(() => {
							newName = pack;
							asking = ASKING.rename;
						})}
				>
					{$_('settings.packs.rename')}
				</button>
			{/if}
			<button
				class="dropdown-option danger"
				onclick={() => choose(() => (asking = ASKING.uninstall))}
			>
				{$_('settings.packs.uninstall')}
			</button>
		</div>
	</details>
{/snippet}

{@render head(menu)}

{#if expanded || pending || backups.length > 0 || asking !== ASKING.nothing}
	<div class="pack-body">
		{#if expanded}
			<div class="pack-sub mono">{entry.repo}</div>
			<!-- Only worth saying when the two disagree: the repo calls it something else, and that is the
			     name the next check asks for. -->
			{#if entry.remotePack}
				<div class="pack-sub">
					{$_('settings.packs.publishedAs', { values: { name: entry.remotePack } })}
				</div>
			{/if}
			{#if lastChecked}
				<div class="pack-sub">
					{$_('settings.packs.lastChecked', {
						values: { when: new Date(lastChecked).toLocaleString() },
					})}
				</div>
			{/if}
		{/if}

		{#if asking === ASKING.rename}
			<label class="pack-rename" use:submitOnEnter={() => act(confirmRename)}>
				<span class="pack-sub">{$_('settings.packs.folderLabel')}</span>
				<input
					class="folder-name"
					type="text"
					bind:this={nameField}
					bind:value={newName}
					onkeydown={(e) => e.key === 'Escape' && (asking = ASKING.nothing)}
				/>
			</label>
			<div class="pack-actions">
				<button class="pill-btn accent" onclick={() => act(confirmRename)}>
					{$_('settings.packs.renameConfirm')}
				</button>
				<button class="pill-btn" onclick={() => (asking = ASKING.nothing)}>
					{$_('settings.packs.cancel')}
				</button>
			</div>
		{/if}

		{#if pending}
			{@const n = counts(pending.diff.changes)}
			<div class="pack-update">
				<div>{$_('settings.packs.filesToWrite', { values: { count: n.write } })}</div>
				{#if n.preserved > 0}
					<div>
						{$_('settings.packs.filesPreserved', { values: { count: n.preserved } })}
					</div>
				{/if}
				<!-- removals FIRST-CLASS: additions can't hurt anyone, a removal can orphan a
			     reference inside a character that is mid-campaign -->
				{#if pending.removedRows.length > 0}
					<div class="pack-warn">
						{$_('settings.packs.rowsRemoved', {
							values: { count: pending.removedRows.length },
						})}
					</div>
					{#if pending.affected.length > 0}
						<div class="pack-warn">
							{$_('settings.packs.charactersAffected', {
								values: { who: pending.affected.map((a) => a.slug).join(', ') },
							})}
						</div>
					{/if}
					<!-- A draft is unsaved work listed nowhere else, so a removal that orphans one is
				     the loss the user can least afford to discover afterwards. -->
					{#if pending.affectedDrafts.length > 0}
						<div class="pack-warn">
							{$_('settings.packs.draftsAffected', {
								values: { who: pending.affectedDrafts.join(', ') },
							})}
						</div>
					{/if}
					<!-- The merge carries a translation by row id, so it has nowhere to put this one.
				     The copy set aside is the only place the text survives. -->
					{#if pending.translatedRows.length > 0}
						<div class="pack-warn">
							{$_('settings.packs.translationsAffected', {
								values: { who: pending.translatedRows.join(', ') },
							})}
						</div>
					{/if}
				{/if}
				{#if pending.staged}
					<div>{$_('settings.packs.readyOffline')}</div>
				{/if}
				<!-- New code bytes void the consent hash, so an enabled plugin STOPS at apply and
			     stays stopped until re-approved — and the sheet's numbers move with it. That
			     is a different sentence from "this pack contains plugins", and the one that
			     has to be said here. -->
				{#if pending.pluginsChanged.length > 0}
					<div class="pack-warn">
						{$_('settings.packs.changesPlugins', {
							values: { list: pending.pluginsChanged.join(', ') },
						})}
					</div>
				{:else if pending.plugins.length > 0}
					<div class="pack-warn">
						{$_('settings.packs.carriesPlugins', {
							values: { list: pending.plugins.join(', ') },
						})}
					</div>
				{/if}
			</div>
		{/if}

		{#if pending}
			<div class="pack-actions" role="group" aria-label={pack}>
				<button
					class="pill-btn accent"
					onclick={() =>
						act(async () => {
							const res = await applyUpdate(pack);
							// it stopped to show rows that would vanish from inside changed files — the
							// second click is the one that accepts them
							askingForRemovals = res.rowRemovals !== undefined;
							await rereadAfterPackChange();
						})}
				>
					{$_('settings.packs.apply')}
				</button>
				{#if askingForRemovals}
					<button
						class="pill-btn"
						onclick={() =>
							act(async () => {
								askingForRemovals = false;
								await applyUpdate(pack, { acceptRowRemovals: true });
								await rereadAfterPackChange();
							})}
					>
						{$_('settings.packs.applyAnyway')}
					</button>
				{/if}
				<!-- accepting a removal is its OWN action: it deletes content a character may be
							     using, so it never rides along with the ordinary update button -->
				{#if pending.diff.changes.some((c) => c.kind === FILE_CHANGE.removed)}
					<button
						class="pill-btn"
						onclick={() =>
							act(async () => {
								await applyUpdate(pack, { removeDeleted: true, acceptRowRemovals: true });
								await rereadAfterPackChange();
							})}
					>
						{$_('settings.packs.applyWithRemovals')}
					</button>
				{/if}
			</div>
		{/if}

		{#if backups.length > 0}
			<PackTranslationBackups {pack} {backups} onRestored={rereadAfterPackChange} />
		{/if}

		<!-- said at the moment of deciding, and quantified: a pack IS the rules it carries -->
		{#if asking === ASKING.uninstall}
			<div class="pack-warn">
				{entriesFrom(pack) === 0
					? $_('settings.packs.uninstallWarnEmpty', { values: { repo: entry.repo } })
					: $_('settings.packs.uninstallWarn', {
							values: { count: entriesFrom(pack), repo: entry.repo },
						})}
			</div>
		{/if}
		{#if asking === ASKING.uninstall}
			<div class="pack-actions">
				<!-- the plugin revoke is PART of uninstalling (it happens inside), not a step this button
				     remembers: consent outlives the files, so it can't hang off one caller -->
				<button
					class="pill-btn accent"
					onclick={() =>
						act(async () => {
							await uninstallPack(pack);
							asking = ASKING.nothing;
							await rereadAfterPackChange();
						})}
				>
					{$_('settings.packs.uninstallConfirm')}
				</button>
				<button class="pill-btn" onclick={() => (asking = ASKING.nothing)}>
					{$_('settings.packs.cancel')}
				</button>
			</div>
		{/if}
	</div>
{/if}

{#if undoing}
	<PackUndoDialog {pack} onChoose={undo} onCancel={() => (undoing = false)} />
{/if}

<style>
	.pack-menu .dropdown-menu {
		inset-inline: auto 0;
	}
	.pack-menu summary {
		display: grid;
		place-items: center;
		min-width: var(--size-8);
		min-height: var(--size-8);
		cursor: pointer;
	}
	.dropdown-option.danger {
		color: var(--color-danger);
	}
	.pack-body {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-2) var(--space-3) var(--space-3);
	}
	.pack-sub {
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
		overflow-wrap: anywhere;
	}
	.pack-update {
		font-size: var(--font-size-sm);
	}
	.pack-warn {
		font-size: var(--font-size-sm);
		color: var(--color-warning);
	}
	.pack-rename,
	.pack-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
		margin-top: var(--space-1);
	}
	.folder-name {
		width: 18ch;
		font-family: var(--font-mono);
		font-size: var(--font-size-sm);
		padding: var(--space-1-5) var(--space-2-5);
		color: var(--color-text);
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius);
	}
</style>
