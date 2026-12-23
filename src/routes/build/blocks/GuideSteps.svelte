<script lang="ts">
	// Where the walk is: the chapter in words and eight bars, one per chapter, which stay eight. A bar
	// under the pointer or the focus says what its chapter is and what it still asks, with a button that
	// opens it; a press on the bar opens it outright. A finger has no hover, so its first press reads.
	import { _ } from '#lib/i18n/index.ts';
	import { build } from '../build-view-model.svelte';
	import {
		CHAPTER_STATE,
		GUIDE_CHAPTERS,
		chapterNameKey,
		chapterOf,
		isClosed,
		type GuideChapter,
	} from '../guide-steps';
	const b = build;

	const now = $derived(b.guide.step ? chapterOf(b.guide.step) : null);
	/** The steps of this chapter, said only when it has more than one. */
	const inChapter = $derived(b.guide.steps.filter((step) => chapterOf(step) === now));
	const chapterName = (chapter: GuideChapter) => $_(chapterNameKey(chapter, !!b.edit));

	let told = $state<GuideChapter | null>(null);
	const toldReading = $derived(
		b.owed.guideChapters.find(({ chapter }) => chapter === told) ?? null,
	);
	/** The first press of a finger only reads: the same press must not also leave the step. */
	let isReadingPress = false;

	function open(chapter: GuideChapter): void {
		told = null;
		b.owed.guideChapter(chapter);
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<nav
	class="guide-steps"
	aria-label={$_('build.guide.steps')}
	onpointerleave={(event) => event.pointerType === 'mouse' && (told = null)}
	onfocusout={(event) => {
		if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget))
			told = null;
	}}
	onkeydown={(event) => {
		if (event.code !== 'Escape' || !told) return;
		event.stopPropagation();
		told = null;
	}}
>
	{#if now}
		<p class="guide-now">
			{$_('build.guide.stepOf', {
				values: { step: GUIDE_CHAPTERS.indexOf(now) + 1, total: GUIDE_CHAPTERS.length },
			})} · <b>{chapterName(now)}</b>
			{#if inChapter.length > 1 && b.guide.step}
				<span class="guide-part">
					{$_('build.guide.partOf', {
						values: { part: inChapter.indexOf(b.guide.step) + 1, total: inChapter.length },
					})}
				</span>
			{/if}
		</p>
	{/if}
	<ol class="guide-bars">
		{#each b.owed.guideChapters as { chapter, state } (chapter)}
			<li>
				<button
					class="guide-bar {state}"
					aria-current={state === CHAPTER_STATE.now ? 'step' : undefined}
					aria-label="{chapterName(chapter)}: {$_(`build.guide.state.${state}`)}"
					onpointerenter={(event) => event.pointerType === 'mouse' && (told = chapter)}
					onpointerdown={(event) =>
						(isReadingPress = event.pointerType !== 'mouse' && told !== chapter)}
					onfocus={(event) => event.currentTarget.matches(':focus-visible') && (told = chapter)}
					onclick={() => {
						// a chapter with nothing in it says why instead of opening an empty pane
						if (isReadingPress || isClosed(state)) told = chapter;
						else open(chapter);
						isReadingPress = false;
					}}
				>
					<i></i>
				</button>
			</li>
		{/each}
	</ol>
	{#if toldReading}
		{@const { chapter, state, owed } = toldReading}
		{@const at = GUIDE_CHAPTERS.indexOf(chapter)}
		<div
			class="guide-card"
			class:from-end={at >= GUIDE_CHAPTERS.length / 2}
			style:--from-start="{(at / GUIDE_CHAPTERS.length) * 100}%"
			style:--from-end="{((GUIDE_CHAPTERS.length - 1 - at) / GUIDE_CHAPTERS.length) * 100}%"
		>
			<b>{at + 1}. {chapterName(chapter)}</b>
			<span class="guide-state">{$_(`build.guide.state.${state}`)}</span>
			{#each owed as todo (todo.key + JSON.stringify(todo.values ?? {}))}
				<span>{$_(`build.todo.${todo.key}`, { values: todo.values })}</span>
			{/each}
			{#if state !== CHAPTER_STATE.now && !isClosed(state)}
				<button class="btn ghost" onclick={() => open(chapter)}>{$_('build.guide.open')}</button>
			{/if}
		</div>
	{/if}
</nav>

<style>
	.guide-steps {
		position: relative;
		flex: 1;
		min-width: 0;
	}
	.guide-now {
		margin: 0;
		font-size: var(--font-size-sm);
	}
	.guide-part {
		color: var(--color-text-muted);
		font-size: var(--font-size-xs);
	}
	.guide-bars {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
	}
	.guide-bars li {
		flex: 1;
	}
	/* the bar is thin and its target is not: the button is the row's height, the bar is drawn in it */
	.guide-bar {
		display: grid;
		align-items: center;
		inline-size: 100%;
		block-size: var(--size-6);
		padding: 0 var(--space-0-5);
		border: none;
		border-radius: var(--radius-xs);
		background: none;
		cursor: pointer;
	}
	.guide-bar i {
		block-size: var(--space-1-5);
		border-radius: var(--radius-full);
		background: var(--color-border-strong);
	}
	.guide-bar:hover i {
		background: var(--color-text-muted);
	}
	.guide-bar.done i {
		background: var(--color-good);
	}
	.guide-bar.now i {
		background: var(--color-accent);
	}
	/* nothing to choose there: an outline, so it is told from an open chapter without its colour */
	.guide-bar.notNeeded i,
	.guide-bar.waitsForClass i {
		background: none;
		border: var(--border-thin) dashed var(--color-border-strong);
	}
	.guide-bar:focus-visible {
		outline: var(--focus-ring);
	}
	/* touches the bars, so the pointer never crosses a gap on its way to the button */
	.guide-card {
		position: absolute;
		z-index: 20;
		inset-block-start: 100%;
		inset-inline-start: var(--from-start);
		inline-size: max-content;
		max-inline-size: 260px;
		display: grid;
		justify-items: start;
		gap: var(--space-1);
		padding: var(--space-2-5) var(--space-3);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-md);
		background: var(--color-surface);
		box-shadow: var(--shadow-2);
		font-size: var(--font-size-sm);
	}
	.guide-card.from-end {
		inset-inline: auto var(--from-end);
	}
	.guide-state {
		color: var(--color-text-muted);
		font-size: var(--font-size-xs);
	}
	.guide-card .btn {
		margin-block-start: var(--space-1);
	}
	@media (--finger) {
		.guide-bar {
			block-size: var(--size-9);
		}
	}
</style>
