<script lang="ts">
	// The walk's steps over the picker: numbered, the done ones ticked, any one openable. On a phone
	// the list folds to one line of progress, since the picker under it needs the height.
	import { _ } from '#lib/i18n/index.ts';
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
	<ol class="guide-list">
		{#each steps as step, i (i)}
			{@const isDone = isStepDone(step, b.todos)}
			<li>
				<button
					class="guide-step"
					class:done={isDone}
					class:now={i === b.guide.current}
					aria-current={i === b.guide.current ? 'step' : undefined}
					onclick={() => b.guideJump(i)}
				>
					<b aria-hidden="true">{isDone ? '✓' : i + 1}</b>{label(i)}
				</button>
			</li>
		{/each}
	</ol>
	<div class="guide-progress">
		<span>{$_('build.guide.stepOf', { values: { step: b.guide.current + 1, total: steps.length } })}</span>
		<span class="guide-bar" role="presentation"
			><i style:inline-size="{(done / Math.max(steps.length, 1)) * 100}%"></i></span
		>
	</div>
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
		display: none;
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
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
	@media (max-width: 640px) {
		.guide-list {
			display: none;
		}
		.guide-progress {
			display: block;
		}
	}
</style>
