<script lang="ts">
	// The phone's Bio tab (P16–P16c): who the character is, everything they have, and what the player
	// writes while playing — three inner tabs, so none of the three pushes the others off the screen.
	import type { Character } from '#lib/character/schema.ts';
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { walkInlineOptions } from '#lib/util/option-walk.ts';
	import { _ } from '#lib/i18n/index.ts';
	import Portrait from '#lib/components/Portrait.svelte';
	import PanelCard from '../blocks/PanelCard.svelte';
	import NoteLines from '../blocks/NoteLines.svelte';
	import CharacterFacts from './CharacterFacts.svelte';

	let { c, s }: { c: Character; s: CharacterSheet } = $props();

	const SECTIONS = ['about', 'features', 'notes'] as const;
	type Section = (typeof SECTIONS)[number];
	let section = $state<Section>('about');
	const sectionId = (id: Section) => `phone-bio-${id}`;

	function walkSections(event: KeyboardEvent): void {
		walkInlineOptions(event, {
			ids: [...SECTIONS],
			previewId: section,
			onpreview: (next) => {
				const found = SECTIONS.find((id) => id === next);
				if (!found) return;
				section = found;
				document.getElementById(sectionId(found))?.focus();
			},
		});
	}
</script>

<div class="segment-group bio-sections" role="tablist" aria-label={$_('combat.bio.sections')}>
	{#each SECTIONS as id (id)}
		<button
			type="button"
			role="tab"
			id={sectionId(id)}
			class:on={section === id}
			aria-selected={section === id}
			aria-controls="phone-bio-body"
			tabindex={section === id ? 0 : -1}
			onclick={() => (section = id)}
			onkeydown={walkSections}>{$_(`combat.bio.${id}`)}</button
		>
	{/each}
</div>

<div class="bio-body" id="phone-bio-body" role="tabpanel" aria-labelledby={sectionId(section)}>
	{#if section === 'about'}
		<div class="about-who">
			{#if c.build.photo}
				<Portrait source={{ kind: 'stored', id: c.id, name: c.build.photo }} size={72} />
			{/if}
			<CharacterFacts {c} {s} />
		</div>
		<NoteLines
			heading={$_('combat.bio.story')}
			bind:value={c.build.notes}
			empty={$_('combat.bio.storyEmpty')}
		/>
	{:else if section === 'features'}
		<PanelCard pid="features" {c} {s} asTab phone />
	{:else}
		<NoteLines
			heading={$_('combat.bio.notes')}
			headingShown={false}
			bind:value={c.play.notes}
			empty={$_('combat.bio.notesEmpty')}
		/>
	{/if}
</div>

<style>
	/* the three share the width over their words' own widths, each a finger's height (P8), so
	   "Про персонажа" keeps one line at 320 */
	.bio-sections {
		margin-bottom: var(--space-3);
	}
	.bio-sections button {
		flex: 1 1 auto;
		padding-inline: var(--space-2);
		white-space: nowrap;
		min-height: var(--size-touch);
		text-align: center;
	}
	.bio-body {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.about-who {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
	}
</style>
