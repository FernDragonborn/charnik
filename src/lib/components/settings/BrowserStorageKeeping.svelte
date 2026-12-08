<script lang="ts">
	// Browser storage is evictable, and asking the browser to keep it is the web's nearest thing to a
	// folder the person owns. Chrome and Safari decide without asking anyone, Firefox asks the person,
	// so the request waits for a press rather than greeting every first visit with a prompt.
	import { onMount } from 'svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { toastFailure } from '#lib/toast/toast.ts';

	const KEEPING = {
		unknown: 'unknown',
		kept: 'kept',
		notKept: 'notKept',
		refused: 'refused',
		unsupported: 'unsupported',
	} as const;
	type Keeping = (typeof KEEPING)[keyof typeof KEEPING];

	let keeping = $state<Keeping>(KEEPING.unknown);
	let asking = $state(false);

	onMount(async () => {
		if (!('storage' in navigator) || typeof navigator.storage.persist !== 'function') {
			keeping = KEEPING.unsupported;
			return;
		}
		keeping = (await navigator.storage.persisted()) ? KEEPING.kept : KEEPING.notKept;
	});

	async function ask(): Promise<void> {
		asking = true;
		try {
			keeping = (await navigator.storage.persist()) ? KEEPING.kept : KEEPING.refused;
		} catch (e) {
			toastFailure($_('app.actionFailed'), e);
		} finally {
			asking = false;
		}
	}
</script>

{#if keeping !== KEEPING.unknown}
	<div class="setting-row">
		<span class="setting-label">{$_('settings.storage.keep.label')}</span>
		<div class="setting-options">
			<span class="sec-note" role="status">{$_(`settings.storage.keep.${keeping}`)}</span>
			{#if keeping === KEEPING.notKept}
				<button class="pill-btn" onclick={ask} disabled={asking}
					>{$_('settings.storage.keep.ask')}</button
				>
			{/if}
		</div>
	</div>
{/if}
