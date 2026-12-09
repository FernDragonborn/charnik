<script lang="ts">
	// The walk's steps over the picker: one line of where the walk is, which opens to the numbered
	// list — the done ones ticked, any one openable. The picker under it needs the height.
	import { _ } from '#lib/i18n/index.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { build } from '../build-view-model.svelte';
	import { isStepDone, stepId } from '../guide-steps';
	const b = build;

	const steps = $derived(b.guide.steps);
	const done = $derived(b.guide.doneCount(b.todos));
	// an open step reads what is still owed now, not the count the walk started with; a done one
	// keeps the words it was taken with
	const label = (index: number) => {
		const step = steps[index];
		if (!step) return '';
		const live = b.todos.find((todo) => stepId(todo) === stepId(step)) ?? step;
		return $_(`build.todo.${live.key}`, { values: live.values });
	};
</script>

<nav class="guide-steps" aria-label={$_('build.guide.steps')}>
	<!-- folded to where the walk is: the list is for jumping, and open it took half the inspector -->
	<details class="guide-fold">
		<summary class="guide-progress">
			<span class="guide-now"
				>{$_('build.guide.stepOf', { values: { step: b.guide.current + 1, total: steps.length } })} · {label(
					b.guide.current,
				)}</span
			><Icon name="chevron-down" size={12} />
			<span class="guide-bar" role="presentation"
				><i style:inline-size="{(done / Math.max(steps.length, 1)) * 100}%"></i></span
			>
		</summary>
		<ol class="guide-list">
			{#each steps as step, i (i)}
				{@const isDone = isStepDone(step, b.todos)}
				<li>
					<button
						class="guide-step"
						class:done={isDone}
						class:now={i === b.guide.current}
						aria-current={i === b.guide.current ? 'step' : undefined}
						onclick={(event) => {
							event.currentTarget.closest('details')?.removeAttribute('open');
							b.guideJump(i);
						}}
					>
						<b aria-hidden="true">{isDone ? '✓' : i + 1}</b>{label(i)}
					</button>
				</li>
			{/each}
		</ol>
	</details>
</nav>

<style>
	.guide-steps {
		margin-block-end: var(--space-3);
	}
	.guide-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-0-5);
	}
	.guide-step {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		inline-size: 100%;
		padding: var(--space-1) var(--space-2);
		border: none;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--color-text-muted);
		font: inherit;
		font-size: var(--font-size-sm);
		text-align: start;
		cursor: pointer;
	}
	.guide-step:hover {
		color: var(--color-text);
	}
	.guide-step b {
		inline-size: var(--size-5);
		block-size: var(--size-5);
		flex: none;
		display: grid;
		place-items: center;
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-full);
		font-size: var(--font-size-xs);
	}
	.guide-step.done {
		color: var(--color-text);
	}
	.guide-step.done b {
		background: var(--color-good);
		border-color: var(--color-good);
		color: var(--color-bg);
	}
	.guide-step.now {
		color: var(--color-text);
		background: var(--color-accent-soft);
	}
	.guide-step.now b {
		border-color: var(--color-accent);
		color: var(--color-accent);
	}
	.guide-progress {
		display: block;
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-sm);
		font-size: var(--font-size-sm);
		color: var(--color-text);
		cursor: pointer;
		list-style: none;
	}
	.guide-progress :global(svg) {
		vertical-align: middle;
		margin-inline-start: var(--space-1);
		color: var(--color-text-muted);
	}
	.guide-fold[open] .guide-progress :global(svg) {
		rotate: 180deg;
	}
	.guide-progress::-webkit-details-marker {
		display: none;
	}
	.guide-progress:hover {
		background: var(--color-surface-2);
	}
	.guide-progress:focus-visible {
		outline: var(--focus-ring);
		outline-offset: var(--focus-offset);
	}
	.guide-fold[open] .guide-list {
		margin-block-start: var(--space-1);
	}
	.guide-bar {
		display: block;
		block-size: var(--space-1);
		margin-block-start: var(--space-1);
		background: var(--color-surface-2);
		border-radius: var(--radius-full);
		overflow: hidden;
	}
	.guide-bar i {
		display: block;
		block-size: 100%;
		background: var(--color-accent);
	}
</style>
