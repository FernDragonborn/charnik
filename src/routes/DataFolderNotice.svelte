<script lang="ts">
	// The first run starts in the proposed folder without asking; this line says where that is and
	// leads to where it is changed, until the player puts it away (`work/release.md` ▸ R2).
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { app } from '#lib/stores/app.svelte.ts';

	let { folder }: { folder: string } = $props();
	const dismiss = () => (app.dataFolderNotice = null);
</script>

<div class="data-folder-notice" role="status">
	<Icon name="folder" size={16} />
	<span class="data-folder-words">
		{$_('dataFolderNotice.text')} <code>{folder}</code>
	</span>
	<a class="pill-btn" href={resolve('settings?tab=data')} onclick={dismiss}
		>{$_('dataFolderNotice.change')}</a
	>
	<button type="button" class="pill-btn quiet" onclick={dismiss}
		>{$_('dataFolderNotice.dismiss')}</button
	>
</div>

<style>
	.data-folder-notice {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		margin-bottom: var(--space-4);
		padding: var(--space-2-5) var(--space-4);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-lg);
		background: var(--color-surface);
		font-size: var(--font-size-sm);
	}
	.data-folder-words {
		/* the words take a line of their own before they give up width to the buttons */
		flex: 1 1 24ch;
		min-width: 0;
		color: var(--color-text-muted);
		overflow-wrap: anywhere;
	}
	code {
		color: var(--color-text);
		font-family: var(--font-mono);
	}
	.quiet {
		border-color: transparent;
		background: none;
		color: var(--color-text-muted);
	}
</style>
