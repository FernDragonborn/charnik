<script lang="ts">
	// The walk's last step: the name, who the character came out as, and the button that makes them.
	// The header's field is the same one — either writes the draft — but a walk that ends without
	// asking ends on a Create that will not press.
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { build, rowName } from '../build-view-model.svelte';
	const b = build;

	let { create }: { create: () => void } = $props();

	const who = $derived(
		[
			rowName(b.origin.speciesRow),
			...b.draft.classes.flatMap((c) =>
				c.classId ? [`${rowName(b.row(c.classId))} ${c.level}`] : [],
			),
			rowName(b.origin.backgroundRow),
		]
			.filter(Boolean)
			.join(' · '),
	);
	/** Everything but the name, which this pane asks for itself. */
	const owed = $derived(b.owed.blocking.filter((todo) => todo.kind !== 'name'));
</script>

<form
	class="finish"
	onsubmit={(event) => {
		event.preventDefault();
		if (b.owed.canCreate && !b.saving) create();
	}}
>
	<label class="name-label">
		<span class="eyebrow">{$_('build.nameLabel')}</span>
		<!-- svelte-ignore a11y_autofocus -->
		<input
			class="name-input"
			type="text"
			autofocus
			bind:value={b.draft.name}
			placeholder={$_('build.namePlaceholder')}
		/>
	</label>
	{#if who}<p class="who">{who}</p>{/if}
	{#if owed.length}
		<span class="eyebrow">{$_('build.inspector.stillToDo')}</span>
		<div class="chips">
			{#each owed as todo (todo.key + JSON.stringify(todo.values ?? {}))}
				<button type="button" class="pill-btn" onclick={() => b.owed.openTodo(todo)}>
					{$_(`build.todo.${todo.key}`, { values: todo.values })}
				</button>
			{/each}
		</div>
	{/if}
	<button class="btn primary make" type="submit" disabled={!b.owed.canCreate || b.saving}>
		<Icon name="sparkles" size={14} />
		{$_(b.saving ? 'build.review.saving' : b.edit ? 'build.review.save' : 'build.review.create')}
	</button>
</form>

<style>
	.finish {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		/* the focus ring's room: the pane's body scrolls and would clip it */
		padding: var(--space-1);
		gap: var(--space-3);
	}
	.name-label {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.name-input {
		padding: var(--space-2) var(--space-3);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius);
		background: var(--color-surface-2);
		color: var(--color-text);
		font: inherit;
		font-size: var(--font-size-md);
	}
	.name-input:focus-visible {
		outline: var(--focus-ring);
		outline-offset: var(--focus-offset);
	}
	.who {
		margin: 0;
		color: var(--color-text-muted);
	}
	.make {
		align-self: flex-start;
	}
</style>
