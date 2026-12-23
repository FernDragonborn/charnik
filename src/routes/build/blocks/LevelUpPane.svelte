<script lang="ts">
	// Which class gains the level a level-up places: one line per class with its next level and what
	// that level is named for, and a line for a class the character does not have yet. A press gives
	// the level; the line it went to opens on what the level brought, each feature a collapsed article.
	// A level that owes a pick of its own (a feat slot, a subclass) moves the inspector to it instead —
	// see `level-up-pick.svelte.ts`.
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { build, rowName } from '../build-view-model.svelte';
	import { rowText } from '../rows';
	import { classFeatureLines } from '#lib/build/derive.ts';
	const b = build;
	const pick = b.levelUp;

	const lines = $derived(
		b.graph
			? classFeatureLines({
					classes: b.draft.classes,
					graph: b.graph,
					system: b.draft.system,
					nameOf: (r) => rowName(r),
				})
			: [],
	);

	/** Each class row as the question shows it: the level it had, the one it would reach, and the
	 *  features that level brings (they are look-ahead lines until the level is given). */
	const rows = $derived(
		b.draft.classes.flatMap((c, index) => {
			if (!c.classId) return [];
			const saved = pick.savedLevelOf(c.classId);
			const taken = pick.raisedIndex === index;
			const from = taken ? saved : c.level;
			const brings = lines.filter((f) => f.classId === c.classId && f.level === from + 1);
			return [{ index, name: rowName(b.row(c.classId)), from, to: from + 1, taken, brings }];
		}),
	);

	let open = $state(new Set<string>());
	const toggle = (id: string) => {
		const next = new Set(open);
		if (!next.delete(id)) next.add(id);
		open = next;
	};
</script>

<div class="levels">
	{#each rows as r (r.index)}
		<div class="level" class:taken={r.taken}>
			<button class="choice" aria-pressed={r.taken} onclick={() => pick.give(r.index)}>
				<b>{r.name} {r.from} → {r.to}</b>
				<span class="brings">
					{r.brings.map((f) => rowName(f.row)).join(' · ') || $_('build.levelUp.nothingNew')}
				</span>
				{#if r.taken}<Icon name="check" size={14} />{/if}
			</button>
			{#if r.taken && r.brings.length}
				<div class="brought">
					{#each r.brings as f (f.row.effectiveId)}
						{@const prose = rowText(f.row)}
						{@const isOpen = open.has(f.row.effectiveId)}
						<button
							class="article"
							aria-expanded={isOpen}
							title={$_(isOpen ? 'build.levelUp.readLess' : 'build.levelUp.readMore')}
							onclick={() => toggle(f.row.effectiveId)}
						>
							<span class="lvl is-new">{f.level}</span>
							<span class="ftext">
								<b>{rowName(f.row)}<span class="new-tag">{$_('build.classes.new')}</span></b>
								{#if prose}<span class="prose" class:clamp-2={!isOpen}>{prose}</span>{/if}
							</span>
						</button>
					{/each}
				</div>
			{/if}
		</div>
	{/each}
	<button
		class="choice"
		onclick={pick.giveToNewClass}
		disabled={!b.classRows.canRaiseLevel && !pick.owed}
	>
		<b>{$_('build.levelUp.newClass')}</b>
		<span class="brings">{$_('build.levelUp.newClassSub')}</span>
	</button>
</div>

<style>
	.levels {
		display: grid;
		gap: var(--space-2);
	}
	.level.taken {
		border: var(--border-thin) solid var(--color-accent);
		border-radius: var(--radius-md);
		background: var(--color-accent-soft);
	}
	.choice {
		all: unset;
		box-sizing: border-box;
		display: flex;
		align-items: baseline;
		gap: var(--space-3);
		width: 100%;
		padding: var(--space-3);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-md);
		background: var(--color-surface);
		cursor: pointer;
	}
	.level.taken .choice {
		border-color: transparent;
		background: transparent;
	}
	.choice:hover:not(:disabled) {
		background: var(--color-surface-2);
	}
	.choice:focus-visible {
		outline: var(--focus-ring);
		outline-offset: -2px;
	}
	.choice:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.choice b {
		font-family: var(--font-display);
		font-weight: 600;
		white-space: nowrap;
	}
	.choice .brings {
		flex: 1;
		text-align: end;
		color: var(--color-text-muted);
		font-size: var(--font-size-sm);
	}
	.level.taken .choice b {
		color: var(--color-accent-bright);
	}
	.brought {
		display: grid;
		gap: var(--space-1);
		padding: 0 var(--space-3) var(--space-3);
	}
	.article {
		all: unset;
		box-sizing: border-box;
		display: flex;
		gap: var(--space-2);
		align-items: flex-start;
		padding: var(--space-1-5);
		border-radius: var(--radius-sm);
		cursor: pointer;
	}
	.article:hover {
		background: var(--color-surface-2);
	}
	.article:focus-visible {
		outline: var(--focus-ring);
		outline-offset: -2px;
	}
	/* the clamp's own size and colour, kept when the article is opened in full */
	.prose {
		font-size: var(--font-size-xs);
		line-height: 1.45;
		color: var(--color-text-muted);
	}
	.lvl {
		min-width: var(--size-5);
		text-align: center;
	}
</style>
