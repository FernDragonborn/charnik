<script lang="ts">
	// Settings ▸ Updates — content packs (docs/plan.md · REL-4). The dropdown governs the NETWORK
	// only; APPLYING is always the button, never automatic (docs/internals/security.md §7). The manual check
	// deliberately bypasses the once-a-day throttle, because "I want to test this one" is the real
	// use. Desktop-only: the web build serves the content of its own deploy.
	import SegmentedChoice from '../SegmentedChoice.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { toastFailure, sayIfFails } from '#lib/toast/toast.ts';
	import { submitOnEnter } from '#lib/actions/submitOnEnter.ts';
	import {
		missingBundled,
		packConfig,
		setUpdateMode,
		SHIPPED_PACK_REPO,
		UPDATE_MODE,
	} from '#lib/content/packs.svelte.ts';
	import { restoreBundledPacks } from '#lib/content/provider.ts';
	import { updates, checkNow } from '#lib/content/remote/updates.svelte.ts';
	import { discoverPacks, installPack } from '#lib/content/remote/pack-lifecycle.ts';
	import { rereadAfterPackChange } from './packs-on-disk.svelte.ts';

	const modes = [UPDATE_MODE.off, UPDATE_MODE.notify, UPDATE_MODE.download];

	let repoUrl = $state('');
	/** Folder name typed for a pack whose own name is already taken — keyed by its REMOTE name, which
	 *  is the one thing that doesn't change while the user edits the other one. */
	const folderName = $state<Record<string, string>>({});
	/** The pack whose install stopped because it publishes under a source another pack already
	 *  claims, waiting for a second click: the first is not consent to
	 *  something the user has not been told yet. */
	let claimToAccept = $state<string | null>(null);
	let restoring = $state(false);

	/** Install a discovered pack under the folder name shown — the Install button, and Enter in the
	 *  folder field beside it. */
	/** A click's disk work, said if it fails — the disk is where these go wrong (full, locked,
	 *  gone), and a rejected promise in an `onclick` only resets the button. */
	const act = (work: () => Promise<unknown>) => sayIfFails($_('app.actionFailed'), work());

	async function installFound(found: (typeof updates.discovered)[number]) {
		const res = await installPack(found.pack, {
			localName: folderName[found.pack] ?? found.localName,
		});
		// it stopped to say this pack publishes under a source name another pack already uses — the
		// message is in `updates.error`, and the accept button is the click that takes it
		claimToAccept = res?.sourceClaim !== undefined ? found.pack : null;
		await rereadAfterPackChange();
	}
</script>

<p class="sec-note">{$_('settings.packs.desc')}</p>

{#if !updates.supported}
	<p class="empty">{$_('settings.packs.desktopOnly')}</p>
{:else}
	<div class="setting-row">
		<span class="setting-label">{$_('settings.packs.mode')}</span>
		<div class="setting-options">
			<SegmentedChoice
				label={$_('settings.packs.mode')}
				value={packConfig.updates}
				choices={modes.map((id) => ({ id, label: $_(`settings.packs.modes.${id}`) }))}
				onpick={setUpdateMode}
			/>
		</div>
	</div>
	<div class="setting-row check-row">
		<span class="setting-label"></span>
		<div class="setting-options">
			<button
				class="pill-btn"
				disabled={updates.checking}
				onclick={() => checkNow({ manual: true })}
			>
				{updates.checking ? $_('settings.packs.checking') : $_('settings.packs.checkNow')}
			</button>
		</div>
	</div>

	<!-- ADD a pack: paste a repo URL, see what it holds, then install one. Deliberately two steps —
	     a repo can hold several packs, and a pack may carry plugins the user must see first. -->
	<div class="setting-row">
		<span class="setting-label">{$_('settings.packs.addLabel')}</span>
		<div class="setting-options add-row">
			<input
				class="add-url"
				type="url"
				bind:value={repoUrl}
				placeholder={$_('settings.packs.addPlaceholder')}
				onkeydown={(e) => e.key === 'Enter' && repoUrl && act(() => discoverPacks(repoUrl))}
			/>
			<button
				class="pill-btn"
				disabled={updates.checking || repoUrl.trim() === ''}
				onclick={() => act(() => discoverPacks(repoUrl.trim()))}
			>
				{$_('settings.packs.lookUp')}
			</button>
		</div>
	</div>

	<!-- Deleting a pack forgets its entry, and the URL with it — so the content Charnik itself
	     publishes has to be reachable from here, or the one pack everyone starts with is gone behind
	     a link nobody memorised. -->
	<p class="sec-note repo-hint">
		<span>{$_('settings.packs.ownRepoHint')} <span class="mono">{SHIPPED_PACK_REPO}</span></span>
		<button
			class="pill-btn"
			disabled={updates.checking}
			onclick={() => {
				repoUrl = SHIPPED_PACK_REPO;
				act(() => discoverPacks(SHIPPED_PACK_REPO));
			}}
		>
			{$_('settings.packs.ownRepoLoad')}
		</button>
	</p>

	{#if updates.discovered.length > 0}
		<p class="list-label">
			{$_('settings.packs.foundIn', { values: { repo: updates.discovered[0]?.repo ?? '' } })}
		</p>
		<div class="pack-list">
			{#each updates.discovered as found (found.pack)}
				<div class="pack-row">
					<div class="pack-meta">
						<div class="pack-name">{found.pack}</div>
						<div class="pack-sub">
							{$_('settings.packs.filesInPack', { values: { count: found.files } })}
						</div>
						{#if found.plugins.length > 0}
							<div class="pack-warn">
								{$_('settings.packs.carriesPlugins', {
									values: { list: found.plugins.join(', ') },
								})}
							</div>
						{/if}
						<!-- The name this repo uses is already somebody's folder. Two repos may both publish
						     `srd-2024` and folder names are not theirs to reserve, so it gets one beside it —
						     said out loud, with the name editable, rather than decided silently. -->
						{#if !found.installed && found.localName !== found.pack}
							<div class="pack-warn">
								{$_('settings.packs.nameTaken', { values: { name: found.pack } })}
							</div>
							<label class="pack-rename" use:submitOnEnter={() => act(() => installFound(found))}>
								<span class="pack-sub">{$_('settings.packs.folderLabel')}</span>
								<input
									class="add-url"
									type="text"
									value={folderName[found.pack] ?? found.localName}
									oninput={(e) => (folderName[found.pack] = e.currentTarget.value)}
								/>
							</label>
						{/if}
					</div>
					<div class="pack-actions" role="group" aria-label={found.pack}>
						{#if found.installed}
							<span class="pack-sub">{$_('settings.packs.alreadyInstalled')}</span>
						{:else}
							<button class="pill-btn accent" onclick={() => act(() => installFound(found))}>
								{$_('settings.packs.install')}
							</button>
							{#if claimToAccept === found.pack}
								<button
									class="pill-btn"
									onclick={() =>
										act(async () => {
											claimToAccept = null;
											await installPack(found.pack, {
												localName: folderName[found.pack] ?? found.localName,
												acceptSourceClaim: true,
											});
											await rereadAfterPackChange();
										})}
								>
									{$_('settings.packs.installAnyway')}
								</button>
							{/if}
						{/if}
					</div>
				</div>
			{/each}
		</div>
	{/if}

	<!-- A bundled pack that isn't on disk. Listed whether or not the launch prompt was silenced:
	     "I meant to delete it" answers a QUESTION, it does not take the undo away. -->
	{#if missingBundled.packs.length > 0}
		<p class="list-label">{$_('settings.packs.missingLabel')}</p>
		<div class="pack-list">
			{#each missingBundled.packs as pack (pack)}
				<div class="pack-row">
					<div class="pack-meta">
						<div class="pack-name">{pack}</div>
						<div class="pack-sub">{$_('settings.packs.missingNote')}</div>
					</div>
					<div class="pack-actions" role="group" aria-label={pack}>
						<button
							class="pill-btn accent"
							disabled={restoring}
							onclick={() =>
								act(async () => {
									restoring = true;
									try {
										await restoreBundledPacks([pack]);
										missingBundled.packs = missingBundled.packs.filter((p) => p !== pack);
										await rereadAfterPackChange();
									} catch (e) {
										toastFailure($_('app.actionFailed'), e);
									} finally {
										restoring = false;
									}
								})}
						>
							{$_('settings.packs.restore')}
						</button>
					</div>
				</div>
			{/each}
		</div>
	{/if}
{/if}

<style>
	/* the action that belongs to the choice above it, so no line parts them */
	.check-row {
		border-top: 0;
		padding-top: 0;
	}
	.list-label {
		margin: var(--space-4) 0 0;
		font-size: var(--font-size-xs);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--color-text-muted);
	}
	.pack-list {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin-top: var(--space-3);
	}
	.pack-row {
		display: flex;
		gap: var(--space-3);
		align-items: flex-start;
		justify-content: space-between;
		padding: var(--space-3);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius);
		background: var(--color-surface);
	}
	.pack-meta {
		display: flex;
		flex-direction: column;
		gap: var(--space-0-5);
		min-width: 0;
	}
	.pack-name {
		font-weight: 600;
	}
	.pack-sub {
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
		overflow-wrap: anywhere;
	}
	.pack-warn {
		color: var(--color-warning);
	}
	.repo-hint {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
		margin-top: var(--space-2);
	}
	.add-row {
		flex: 1;
	}
	.add-url {
		flex: 1;
		min-width: min(280px, 100%);
		font-family: var(--font-mono);
		font-size: var(--font-size-sm);
		padding: var(--space-1-5) var(--space-2-5);
		color: var(--color-text);
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius);
	}
	/* The folder a pack lands in, editable inline — on a collision before installing, and afterwards
	   from the installed row. Narrower than the URL field it borrows its look from: it holds one
	   folder name, not a link. */
	.pack-rename {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
		margin-top: var(--space-2);
	}
	.pack-rename .add-url {
		flex: 0 1 auto;
		min-width: 0;
		width: 18ch;
	}
	/* the buttons keep their line until they would take most of the row, then stack */
	.pack-actions {
		display: flex;
		flex-shrink: 0;
		max-width: 60%;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: var(--space-2);
	}
	@media (max-width: 640px) {
		.pack-row {
			flex-direction: column;
		}
		.pack-actions {
			max-width: none;
			justify-content: flex-start;
		}
	}
</style>
