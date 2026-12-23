<script lang="ts">
	import { NAME_FIELD_ID } from '../inspector-specs';
	// The bottom of the sheet: what is still open, and the one button that turns a draft into a
	// character. Each unfinished line is a LINK to the control that fixes it — a list of complaints
	// you can't act on is just nagging.
	import Icon from '#lib/components/Icon.svelte';
	import PluginNeeds from '#lib/components/PluginNeeds.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { build } from '../build-view-model.svelte';
	const b = build;

	// the parent owns navigation-on-save (goto Combat); this bar just triggers it. `discard` drops an
	// edit or a level-up and leaves the character as it was saved.
	// `isFolded` is the head's: a phone's bar folds with it, to what is owed and Create on one line.
	let {
		create,
		discard,
		isFolded = false,
	}: { create: () => void; discard: () => void; isFolded?: boolean } = $props();
	/** The player opened the folded bar to read the list; scrolling on or to the top folds it again. */
	let isOpened = $state(false);
	$effect(() => {
		if (!isFolded) isOpened = false;
	});
	const owes = $derived(
		$_('build.review.stillToDo', { values: { count: b.owed.blocking.length } }),
	);
</script>

<div class="card review" class:ready={b.owed.canCreate} class:folded={isFolded && !isOpened}>
	<div class="left">
		{#if b.owed.blocking.length}
			<span class="eyebrow owes">{owes}</span>
			<button class="pill-btn owes-button" onclick={() => (isOpened = true)}>
				{owes}
				<Icon name="chevron-up" size={12} />
			</button>
			<div class="todos">
				<button class="pill-btn todo guide" onclick={b.owed.startGuide}>
					<Icon name="chevron-right" size={12} />{$_('build.guide.start')}
				</button>
				{#each b.owed.blocking as todo (todo.key + JSON.stringify(todo.values ?? {}))}
					{@const target = b.owed.todoTarget(todo)}
					{@const text = $_(`build.todo.${todo.key}`, { values: todo.values })}
					{#if target}
						<button class="pill-btn todo" onclick={() => b.owed.openTodo(todo)}>{text}</button>
					{:else if todo.kind === 'name'}
						<!-- the name is typed in the header, not picked: the press puts the caret there -->
						<button
							class="pill-btn todo"
							onclick={() => document.getElementById(NAME_FIELD_ID)?.focus()}
						>
							{text}
						</button>
					{:else}
						<span class="pill-btn todo static">{text}</span>
					{/if}
				{/each}
			</div>
		{:else}
			<span class="eyebrow ready-label">{$_('build.review.ready')}</span>
			<p class="subtext">{$_('build.review.readyBody')}</p>
		{/if}
		{#if b.sheet?.missing.length}
			<p class="subtext warn">
				{$_('build.review.missingContent', { values: { list: b.sheet.missing.join(', ') } })}
			</p>
		{/if}
		<PluginNeeds issues={b.sheet?.deriveIssues ?? []} />
	</div>

	{#if b.edit}
		<button class="pill-btn discard" disabled={b.saving} onclick={discard}>
			{$_('build.review.discardEdit')}
		</button>
	{/if}
	<button class="create" disabled={!b.owed.canCreate || b.saving} onclick={create}>
		{#if b.saving}
			{$_('build.review.saving')}
		{:else}
			<Icon name="sparkles" size={13} />
			{$_(b.edit ? 'build.review.save' : 'build.review.create')}
		{/if}
	</button>
</div>

<style>
	.review {
		display: flex;
		align-items: flex-start;
		gap: var(--space-4-25);
		margin-top: var(--space-1);
		border-color: var(--color-accent-deep);
		background: linear-gradient(180deg, var(--color-accent-soft), var(--color-surface));
	}
	.review.ready {
		border-color: var(--color-good);
		background: linear-gradient(180deg, var(--color-good-soft), var(--color-surface));
	}
	.left {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.owes-button {
		display: none;
	}
	.ready-label {
		color: var(--color-good);
	}
	.todos {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1-5);
	}
	.todo {
		border-color: var(--color-accent-deep);
		color: var(--color-accent-bright);
	}
	.todo:hover {
		background: var(--color-accent-soft);
		border-color: var(--color-accent);
	}
	.todo.static {
		cursor: default;
	}
	.todo.static:hover {
		background: transparent;
	}
	.create {
		flex: none;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-sm);
		background: var(--color-accent-deep);
		border: var(--border-thin) solid var(--color-accent-deep);
		color: var(--color-accent-text);
		border-radius: var(--radius);
		padding: var(--space-2-5) var(--space-4-5);
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		gap: var(--space-1-5);
	}
	.create:hover:not(:disabled) {
		background: var(--color-accent);
	}
	.create:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}
	.create:focus-visible {
		outline: var(--focus-ring);
		outline-offset: var(--focus-offset);
	}

	@media (max-width: 700px) {
		.review {
			flex-direction: column;
		}
	}
	/* on a phone the sheet is long and Create would sit under all of it: the bar stays at the
	   bottom of the screen, its todos one line that scrolls sideways, so what is owed and the way
	   out are always in reach */
	@media (max-width: 640px) {
		.review {
			position: sticky;
			bottom: 0;
			z-index: 5;
			gap: var(--space-2);
			padding: var(--space-2-5) var(--space-3);
			box-shadow: var(--shadow-2);
		}
		.todos {
			flex-wrap: nowrap;
			overflow-x: auto;
		}
		.todo {
			flex: none;
		}
		.create {
			align-self: stretch;
			justify-content: center;
		}
		.review.folded {
			flex-direction: row;
			align-items: center;
		}
		.folded .todos,
		.folded .subtext,
		.folded .discard,
		.folded .owes {
			display: none;
		}
		.folded .owes-button {
			display: inline-flex;
			align-self: flex-start;
			align-items: center;
			gap: var(--space-1);
			color: var(--color-accent-bright);
		}
	}
</style>
