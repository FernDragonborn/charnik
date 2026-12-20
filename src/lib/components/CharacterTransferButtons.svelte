<script lang="ts">
	// Every character out as one file, and a file of them back in. On the web it is the only way the
	// saves leave the browser; on the desktop it is the same file to hand to a friend. Import reads the
	// file first and says what it found, then writes each save as a new character beside the ones here.
	import { _ } from '#lib/i18n/index.ts';
	import Icon from './Icon.svelte';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import { getUserStorage } from '#lib/storage/provider.ts';
	import {
		exportCharacters,
		readImport,
		writeImport,
		type ImportPreview,
	} from '#lib/character/character-transfer.ts';
	import { loadRoster } from '#lib/character/store.svelte.ts';
	import { downloadFile } from '#lib/util/download-file.ts';
	import { sayIfFails, toast } from '#lib/toast/toast.ts';

	let fileInput = $state<HTMLInputElement>();
	let preview = $state<ImportPreview | null>(null);

	async function exportAll(): Promise<void> {
		const { text, count } = await exportCharacters(getUserStorage());
		if (!count) return toast($_('settings.transfer.nothingToExport'));
		downloadFile('charnik-characters.json', text);
	}

	const sayRefused = (refused: readonly string[]): void => {
		if (refused.length)
			toast($_('settings.transfer.refused', { values: { count: refused.length } }), {
				description: refused.join(' · '),
			});
	};

	async function readFile(file: File): Promise<void> {
		const read = await readImport(getUserStorage(), await file.text());
		if (read.saves.length) preview = read;
		else sayRefused(read.refused);
	}

	async function importRead(read: ImportPreview): Promise<void> {
		const imported = await writeImport(getUserStorage(), read.saves);
		await loadRoster();
		toast.success($_('settings.transfer.imported', { values: { count: imported.length } }));
		sayRefused(read.refused);
	}
</script>

<button class="pill-btn" onclick={() => sayIfFails($_('app.actionFailed'), exportAll())}>
	<Icon name="download" size={13} />
	{$_('settings.transfer.export')}
</button>
<button class="pill-btn" onclick={() => fileInput?.click()}>
	<Icon name="upload" size={13} />
	{$_('settings.transfer.import')}
</button>
<input
	bind:this={fileInput}
	type="file"
	accept="application/json,.json"
	hidden
	onchange={(event) => {
		const input = event.currentTarget;
		const file = input.files?.[0];
		input.value = ''; // the same file may be picked again
		if (file) sayIfFails($_('app.actionFailed'), readFile(file));
	}}
/>

{#if preview}
	<ConfirmDialog
		title={$_('settings.transfer.previewTitle')}
		message={[
			$_('settings.transfer.previewFound', { values: { count: preview.saves.length } }),
			preview.alreadyHere
				? $_('settings.transfer.previewAlreadyHere', { values: { count: preview.alreadyHere } })
				: '',
		]
			.filter(Boolean)
			.join(' ')}
		confirmLabel={$_('settings.transfer.previewImport')}
		onConfirm={() => {
			const read = preview;
			preview = null;
			if (read) sayIfFails($_('app.actionFailed'), importRead(read));
		}}
		onCancel={() => (preview = null)}
	/>
{/if}
