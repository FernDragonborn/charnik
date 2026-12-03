<script lang="ts">
	// Every character out as one file, and a file of them back in (audit-ui C6). On the web it is the
	// only way the saves leave the browser; on the desktop it is the same file to hand to a friend.
	import { _ } from '#lib/i18n/index.ts';
	import Icon from '../Icon.svelte';
	import { getUserStorage } from '#lib/storage/provider.ts';
	import { exportCharacters, importCharacters } from '#lib/character/character-transfer.ts';
	import { loadRoster } from '#lib/character/store.svelte.ts';
	import { downloadFile } from '#lib/util/download-file.ts';
	import { sayIfFails, toast } from '#lib/toast/toast.ts';

	let fileInput = $state<HTMLInputElement>();

	async function exportAll(): Promise<void> {
		const { text, count } = await exportCharacters(getUserStorage());
		if (!count) return toast($_('settings.transfer.nothingToExport'));
		downloadFile('charnik-characters.json', text);
	}

	async function importFrom(file: File): Promise<void> {
		const { imported, refused } = await importCharacters(getUserStorage(), await file.text());
		await loadRoster();
		if (imported.length)
			toast.success($_('settings.transfer.imported', { values: { count: imported.length } }));
		if (refused.length)
			toast($_('settings.transfer.refused', { values: { count: refused.length } }), {
				description: refused.join(' · '),
			});
	}
</script>

<section class="sec-head">
	<h2>{$_('settings.transfer.title')}</h2>
	<p class="sec-note">{$_('settings.transfer.blurb')}</p>
</section>
<div class="setting-row">
	<span class="setting-label"></span>
	<div class="setting-options">
		<button class="pill-btn" onclick={() => sayIfFails($_('app.actionFailed'), exportAll())}
			><Icon name="download" size={13} /> {$_('settings.transfer.export')}</button
		>
		<button class="pill-btn" onclick={() => fileInput?.click()}
			><Icon name="upload" size={13} /> {$_('settings.transfer.import')}</button
		>
		<input
			bind:this={fileInput}
			type="file"
			accept="application/json,.json"
			class="hidden-file"
			onchange={(event) => {
				const input = event.currentTarget;
				const file = input.files?.[0];
				input.value = ''; // the same file may be picked again
				if (file) sayIfFails($_('app.actionFailed'), importFrom(file));
			}}
		/>
	</div>
</div>

<style>
	.hidden-file {
		display: none;
	}
</style>
