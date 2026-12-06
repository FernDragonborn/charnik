<script lang="ts">
	// "What changes on the sheet" — the diff between the sheet as it stands and the sheet the
	// highlighted option would produce. Silent when nothing moves, because an empty list here means
	// "this choice touches no number", which is itself the answer.
	import { _ } from '#lib/i18n/index.ts';
	import type { DiffText, SheetChange } from '#lib/build/sheet-diff.ts';

	let { changes, taken = false }: { changes: SheetChange[]; taken?: boolean } = $props();

	/** The diff is computed with no locale, so it hands back catalog keys and this reads them. A key
	 *  with no entry falls back to its last segment: the `damageType.*` list is open, so a homebrew
	 *  pack's own type would otherwise be printed as `damageType.sonic` in the middle of a sentence. */
	const read = (key: string): string => $_(key, { default: key.split('.').at(-1) ?? key });
	const say = (t: DiffText): string =>
		'text' in t
			? t.text
			: 'keys' in t
				? t.keys.map(read).join(', ')
				: $_(t.key, { values: t.values });
</script>

{#if changes.length}
	<div class="changes">
		<span class="eyebrow"
			>{$_(taken ? 'build.inspector.whatChanged' : 'build.inspector.whatChanges')}</span
		>
		<div class="rows">
			{#each changes as c (c.id)}
				<span class="clabel">{say(c.label)}</span>
				<span class="from">{say(c.from)}</span>
				<span class="arrow">→</span>
				<b class="to" class:better={c.better} class:worse={!c.better}>{say(c.to)}</b>
			{/each}
		</div>
	</div>
{/if}

<style>
	.changes {
		border: var(--border-thin) solid var(--color-border-strong);
		background: var(--color-surface-2);
		border-radius: var(--radius-md);
		padding: var(--space-2-5) var(--space-3);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.rows {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto auto;
		gap: var(--space-1) var(--space-2);
		align-items: baseline;
		font-size: var(--font-size-xs);
	}
	.clabel {
		color: var(--color-text-muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.from,
	.arrow {
		font-family: var(--font-mono);
		color: var(--color-text-muted);
	}
	.to {
		font-family: var(--font-mono);
	}
	.to.better {
		color: var(--color-good);
	}
	.to.worse {
		color: var(--color-danger);
	}
</style>
