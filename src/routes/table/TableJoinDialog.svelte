<script lang="ts">
	// The web seat's join question, which the page draws itself (`internals/table-link.md` ▸ A seat in
	// a browser): on the desktop the same question is a native window the page cannot press. What it
	// says is read off the invitation by the seat, and the table's code is what tells a swapped
	// invitation apart, so it is said beside the table's name. The keyboard starts on Cancel.
	import { _ } from '#lib/i18n/index.ts';
	import DialogShell from '#lib/components/DialogShell.svelte';
	import type { JoinQuestion } from '#lib/table-link/types.ts';

	let {
		question,
		name,
		onAnswer,
	}: { question: JoinQuestion; name: string; onAnswer: (yes: boolean) => void } = $props();

	let cancel = $state<HTMLButtonElement | null>(null);
</script>

<DialogShell
	titleId="table-join-title"
	ask={$_('table.webJoin.ask')}
	title={question.table}
	width="min(520px, calc(100vw - 2 * var(--space-4)))"
	initialFocus={cancel}
	onDismiss={() => onAnswer(false)}
>
	<div class="dialog-body">
		<dl class="join-facts">
			<dt>{$_('table.webJoin.as')}</dt>
			<dd>{name}</dd>
			<dt>{$_('table.webJoin.code')}</dt>
			<dd class="join-code">{question.code}</dd>
			<dt>{$_('table.webJoin.through')}</dt>
			<dd>{question.relay}</dd>
		</dl>
		<p>{$_('table.webJoin.body')}</p>
		<details class="join-more" open>
			<summary>{$_('table.webJoin.more')}</summary>
			<p>{$_('table.webJoin.moreBody')}</p>
		</details>
	</div>
	<footer class="dialog-foot">
		<button class="btn ghost" bind:this={cancel} onclick={() => onAnswer(false)}>
			{$_('app.cancel')}
		</button>
		<span class="dialog-spacer"></span>
		<button class="btn primary" onclick={() => onAnswer(true)}>{$_('table.webJoin.join')}</button>
	</footer>
</DialogShell>

<style>
	.join-facts {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: var(--space-1-5) var(--space-3);
		align-items: baseline;
		margin: 0 0 var(--space-3);
	}
	.join-facts dt {
		color: var(--color-text-muted);
	}
	.join-facts dd {
		margin: 0;
	}
	.join-code {
		font-family: var(--font-mono);
		font-size: var(--font-size-lg);
		letter-spacing: var(--tracking-label);
	}
	.join-more {
		border-top: var(--border-thin) solid var(--color-border);
		padding-top: var(--space-2);
	}
	.join-more summary {
		color: var(--color-text-muted);
		cursor: pointer;
	}
</style>
