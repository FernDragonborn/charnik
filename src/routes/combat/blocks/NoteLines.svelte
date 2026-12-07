<script lang="ts">
	// Free prose kept one bullet per line, as the builder's story notes are: read as a list, a line
	// added from the field at the foot, and the whole text behind Edit. Nothing reads it but a human.
	import { growToFit } from '#lib/actions/growToFit.ts';
	import { submitOnEnter } from '#lib/actions/submitOnEnter.ts';
	import { takeFocus } from '#lib/actions/takeFocus.ts';
	import { _ } from '#lib/i18n/index.ts';

	let {
		heading,
		headingShown = true,
		value = $bindable(),
		empty,
	}: {
		heading: string;
		/** Off where a title above already says it — a panel's head, an inner tab. */
		headingShown?: boolean;
		value: string;
		empty: string;
	} = $props();

	const lines = $derived(value.split('\n').filter((line) => line.trim()));
	let editing = $state(false);
	let adding = $state('');

	function addLine(): void {
		const line = adding.trim();
		if (!line) return;
		value = `${value.replace(/\n*$/, '')}\n${line}`.trimStart();
		adding = '';
	}
</script>

<section class="note-lines" aria-label={heading}>
	<div class="note-head">
		{#if headingShown}<span class="eyebrow">{heading}</span>{/if}
		<button class="pill-btn" onclick={() => (editing = !editing)}
			>{$_(editing ? 'combat.bio.done' : 'combat.bio.edit')}</button
		>
	</div>
	{#if editing}
		<textarea
			class="text-field"
			aria-label={heading}
			rows="4"
			bind:value
			use:growToFit
			use:takeFocus></textarea>
	{:else}
		{#if lines.length}
			<ul>
				{#each lines as line, i (i)}<li>{line}</li>{/each}
			</ul>
		{:else}
			<p class="note-empty">{empty}</p>
		{/if}
		<input
			class="text-field"
			type="text"
			aria-label={$_('combat.bio.addLine')}
			placeholder={$_('combat.bio.addLine')}
			bind:value={adding}
			use:submitOnEnter={addLine}
		/>
	{/if}
</section>

<style>
	.note-lines {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.note-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.note-head .pill-btn {
		margin-inline-start: auto;
	}
	.note-empty {
		margin: 0;
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}
	ul {
		margin: 0;
		padding-inline-start: var(--space-4);
	}
	li + li {
		margin-top: var(--space-1);
	}
	textarea {
		resize: vertical;
	}
</style>
