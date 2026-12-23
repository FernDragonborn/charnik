<script lang="ts">
	import { NAME_FIELD_ID } from '../inspector-specs';
	// The sheet's masthead: who this is, and the table's rules behind one button. Scrolling the sheet
	// under it folds it to one line, which keeps the name, the level and what is in force.
	//
	// There is deliberately no "guided vs full sheet" switch: only the full sheet exists (see
	// docs/work/ui.md ▸ N3). A guided flow becomes a second entry point onto this view-model.
	import Icon from '#lib/components/Icon.svelte';
	import Portrait from '#lib/components/Portrait.svelte';
	import { toast } from '#lib/toast/toast.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { build } from '../build-view-model.svelte';
	import { commandChord } from '#lib/util/key-chord.ts';
	import { signed } from '#lib/util/format.ts';
	import TableRules from './TableRules.svelte';
	import { provenance } from '#lib/actions/provenance.ts';
	const b = build;

	let { isFolded = false }: { isFolded?: boolean } = $props();
	const undoHint = $derived($_('build.undo', { values: { chord: commandChord('Z') } }));
	const redoHint = $derived(
		$_('build.redo', { values: { chord: commandChord('Z', { shift: true }) } }),
	);
	const nameLabel = $derived($_('build.nameLabel'));

	let photoInput = $state<HTMLInputElement | null>(null);

	/** Take the picked file, or say why nothing happened. The input is cleared either way so picking
	 *  the SAME file again still fires a change event. */
	async function onPhotoPicked(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		if (!(await b.portrait.setPhoto(file)))
			toast($_('build.portrait.notReadable'), {
				description: $_('build.portrait.notReadableBody'),
			});
	}
</script>

<header class="head" class:folded={isFolded}>
	<h1>
		{$_(
			!b.edit
				? 'build.titleNew'
				: b.levelUp.from === null
					? 'build.titleEdit'
					: 'build.titleLevelUp',
		)}
	</h1>
	<div class="portrait-slot">
		<button
			class="portrait-button"
			use:provenance={b.portrait.portraitSource
				? $_('build.portrait.replace')
				: $_('build.portrait.add')}
			aria-label={b.portrait.portraitSource
				? $_('build.portrait.replace')
				: $_('build.portrait.add')}
			onclick={() => photoInput?.click()}
		>
			<Portrait source={b.portrait.portraitSource} size={38} alt="" />
		</button>
		{#if b.portrait.portraitSource}
			<button
				class="portrait-clear"
				use:provenance={$_('build.portrait.remove')}
				aria-label={$_('build.portrait.remove')}
				onclick={b.portrait.clearPhoto}
			>
				<Icon name="x" size={11} />
			</button>
		{/if}
		<input
			bind:this={photoInput}
			type="file"
			accept="image/*"
			class="hidden-file"
			onchange={onPhotoPicked}
		/>
	</div>

	<label class="namewrap">
		<span class="name-label" aria-hidden="true">{nameLabel}</span>
		<input
			id={NAME_FIELD_ID}
			class="nameinput"
			aria-label={nameLabel}
			placeholder={$_('build.namePlaceholder')}
			bind:value={b.draft.name}
		/>
	</label>

	<span class="level" use:provenance={$_('build.levelTotal')}>
		<b>{b.sheet?.level ?? b.classRows.totalLevel}</b>
		<small>
			{$_('build.levelMeta', { values: { bonus: signed(b.sheet?.proficiencyBonus ?? 2) } })}
		</small>
	</span>

	<!-- the keyboard's Ctrl+Z has to have a face: every way in is doable from the UI, and a shortcut
	     is not a way in for someone who never learns it -->
	<div class="undo">
		<button
			class="icon-button"
			disabled={!b.history.canUndo}
			use:provenance={undoHint}
			aria-label={undoHint}
			onclick={build.history.undo}
		>
			<Icon name="rotate-ccw" size={14} />
		</button>
		<button
			class="icon-button"
			disabled={!b.history.canRedo}
			use:provenance={redoHint}
			aria-label={redoHint}
			onclick={build.history.redo}
		>
			<Icon name="rotate-cw" size={14} />
		</button>
	</div>

	<TableRules />
</header>

<style>
	.head {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding-bottom: var(--space-3);
		margin-bottom: var(--space-3-5);
		border-bottom: var(--border-thin) solid var(--color-border);
		flex-wrap: wrap;
	}
	h1 {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-lg);
		margin: 0;
		white-space: nowrap;
	}
	/* the button IS the portrait: no frame of its own, so the picture is not a picture inside a box */
	.portrait-slot {
		position: relative;
		display: flex;
		line-height: 0;
	}
	.portrait-button {
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
		border-radius: var(--radius-md);
	}
	.portrait-clear {
		position: absolute;
		inset-block-start: -5px;
		inset-inline-end: -5px;
		display: grid;
		place-items: center;
		inline-size: 17px;
		block-size: 17px;
		padding: 0;
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-full);
		background: var(--color-surface);
		color: var(--color-text-muted);
		cursor: pointer;
	}
	.portrait-clear:hover {
		color: var(--color-danger);
	}
	.hidden-file {
		display: none;
	}
	.namewrap {
		flex: 1;
		min-width: 180px;
		max-width: 320px;
	}
	.name-label {
		display: none;
	}
	@media (max-width: 900px) {
		.head .level small {
			display: none;
		}
	}
	@media (max-width: 440px) {
		.namewrap {
			flex: 0 0 100%;
			min-inline-size: 0;
			max-inline-size: none;
			display: grid;
			gap: var(--space-1);
		}
		.name-label {
			display: block;
			color: var(--color-text-muted);
			font-size: var(--font-size-sm);
		}
	}
	.nameinput {
		width: 100%;
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-md);
		color: var(--color-text);
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius);
		padding: var(--space-2) var(--space-3);
	}
	.nameinput:focus-visible {
		outline: var(--focus-ring);
		outline-offset: 1px;
	}
	.level {
		display: inline-flex;
		align-items: baseline;
		gap: var(--space-1-5);
	}
	.level b {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-h5);
		color: var(--color-resource);
	}
	.level small {
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-text-muted);
	}
	.undo {
		display: flex;
		gap: var(--space-0-5);
	}
	.undo button {
		padding: var(--space-1-5);
		border-radius: var(--radius-sm);
	}
	.undo button:hover:not(:disabled) {
		background: var(--color-surface-2);
		color: var(--color-text);
	}
	.undo button:disabled {
		opacity: 0.35;
		cursor: default;
	}
	.undo button:focus-visible {
		outline: var(--focus-ring);
		outline-offset: 1px;
	}
	.head > :global(.table-rules) {
		margin-inline-start: auto;
	}
	.head.folded {
		flex-wrap: nowrap;
		padding-bottom: var(--space-1-5);
		margin-bottom: var(--space-2);
	}
	.folded h1,
	.folded .portrait-slot,
	.folded .name-label,
	.folded .level small {
		display: none;
	}
	.folded .namewrap {
		flex: 1;
		min-inline-size: 0;
	}
	.folded .nameinput {
		padding-block: var(--space-1);
		font-size: var(--font-size-body);
	}
</style>
