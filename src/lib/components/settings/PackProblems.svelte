<script lang="ts">
	// What went wrong with the packs, between the list whose rows act on them and the panel that adds
	// to it: either can cause one.
	import { _ } from '#lib/i18n/index.ts';
	import { packConfigError } from '#lib/content/packs.svelte.ts';
	import { updates } from '#lib/content/remote/updates.svelte.ts';
</script>

<div role="status">
	<!-- Saving the registry failed. Louder than an update error and shown ABOVE it: an update that
	     didn't happen leaves the disk as it was, while a pin that didn't save is a promise this
	     session is still pretending to keep. -->
	{#if packConfigError.message}
		<p class="pack-problem strong">
			{$_('settings.packs.saveFailed', { values: { message: packConfigError.message } })}
		</p>
	{/if}

	<!-- every reason, not just the last: one check walks several repos and several packs, and each can
	     refuse for its own -->
	{#each updates.errors as problem, i (i)}
		<p class="pack-problem">
			{problem.kind === 'i18n' ? $_(problem.key, { values: problem.values }) : problem.message}
		</p>
	{/each}
</div>

<style>
	.pack-problem {
		margin: var(--space-2) 0 0;
		font-size: var(--font-size-sm);
		color: var(--color-warning);
	}
	/* a failed SAVE is not a failed update: the disk is fine, the promise is not */
	.pack-problem.strong {
		border: var(--border-thin) solid var(--color-danger);
		border-radius: var(--radius);
		padding: var(--space-2) var(--space-3);
		color: var(--color-danger);
	}
</style>
