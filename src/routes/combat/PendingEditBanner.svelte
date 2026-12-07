<script lang="ts">
	// An edit or a level-up of this character left half done. It waits here, where the player looks
	// when a session starts, and the sheet keeps playing as saved until the edit is saved.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { _ } from '#lib/i18n/index.ts';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import { deleteDraft, findDraftOf, type DraftRecord } from '#lib/character/draft-repository.ts';
	import type { Character } from '#lib/character/schema.ts';
	import { getUserStorage } from '#lib/storage/provider.ts';
	import { sayIfFails } from '#lib/toast/toast.ts';

	let { character }: { character: Character } = $props();

	let waiting = $state<DraftRecord | null>(null);
	let confirming = $state(false);
	$effect(() => {
		const id = character.id;
		let current = true;
		void findDraftOf(getUserStorage(), id).then((record) => {
			if (current) waiting = record;
		});
		return () => (current = false);
	});

	const level = $derived(character.build.classes.reduce((sum, row) => sum + row.level, 0));

	async function discard(record: DraftRecord): Promise<void> {
		await deleteDraft(getUserStorage(), record.guid);
		waiting = null;
	}
</script>

{#if waiting}
	{@const record = waiting}
	<aside class="pending-edit" aria-live="polite">
		<p>
			<b
				>{record.summary.level > level
					? $_('build.pendingEdit.levelUp', { values: { level: record.summary.level } })
					: $_('build.pendingEdit.edit', { values: { name: character.build.name } })}</b
			>
			<span class="muted">{$_('build.pendingEdit.note')}</span>
		</p>
		<button class="btn ghost" onclick={() => (confirming = true)}
			>{$_('build.pendingEdit.discard')}</button
		>
		<button class="btn primary" onclick={() => void goto(resolve(`build?draft=${record.guid}`))}
			>{$_('build.pendingEdit.resume')}</button
		>
	</aside>
	{#if confirming}
		<ConfirmDialog
			ask={$_('roster.discardDraftAsk')}
			title={character.build.name}
			message={$_('roster.discardDraftBody')}
			confirmLabel={$_('roster.discardDraftConfirm')}
			danger
			onConfirm={() => {
				confirming = false;
				sayIfFails($_('app.actionFailed'), discard(record));
			}}
			onCancel={() => (confirming = false)}
		/>
	{/if}
{/if}

<style>
	.pending-edit {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		margin: 0 0 var(--space-3);
		padding: var(--space-2-5) var(--space-3-5);
		border: var(--border-thin) solid var(--color-resource-line);
		border-inline-start-width: 4px;
		border-radius: var(--radius-md);
		background: var(--color-resource-soft);
	}
	.pending-edit p {
		flex: 1 1 18rem;
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-2);
		font-size: var(--font-size-sm);
	}
</style>
