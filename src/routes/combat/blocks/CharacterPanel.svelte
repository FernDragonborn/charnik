<script lang="ts">
	// What is read about the character, as one panel: Features, Notes — a Journal by session and Cards
	// by kind — and Story, the builder's text. The open tab is remembered per character. As one tab of
	// a column, or as the phone's Bio, the panel has no head, so its tabs stand at its top.
	import type { Character } from '#lib/character/schema.ts';
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { _ } from '#lib/i18n/index.ts';
	import Portrait from '#lib/components/Portrait.svelte';
	import { combat } from '../combat-view-model.svelte';
	import { CHARACTER_TAB, CHARACTER_TABS, NOTES_TAB, NOTES_TABS } from '../character-panel';
	import FeaturesPanel from './panels/FeaturesPanel.svelte';
	import NoteLines from './NoteLines.svelte';
	import CharacterJournal from './CharacterJournal.svelte';
	import CharacterCards from './CharacterCards.svelte';
	import { journalHeadings } from '../journal';
	import SegmentTabs from './SegmentTabs.svelte';
	import CharacterFacts from '../narrow/CharacterFacts.svelte';

	let {
		c,
		s,
		layoutControls,
		tabsShown,
		phone = false,
	}: {
		c: Character;
		s: CharacterSheet;
		layoutControls: boolean;
		/** Off where the panel's head carries the tabs. */
		tabsShown: boolean;
		phone?: boolean;
	} = $props();

	const tab = $derived(combat.layout.activeColumnTab(CHARACTER_TABS));
	const notesTab = $derived(combat.layout.activeColumnTab(NOTES_TABS));
</script>

<div class="character-panel">
	{#if tabsShown}
		<SegmentTabs
			ids={CHARACTER_TABS}
			active={tab}
			label={$_('combat.panel.character')}
			labelOf={(id) => $_(`combat.bio.${id}`)}
			idPrefix="character-tab-"
			controls="character-panel-body"
			onpick={(id) => combat.layout.pickColumnTab(CHARACTER_TABS, id)}
		/>
	{/if}
	<div
		class="character-body"
		id="character-panel-body"
		role="tabpanel"
		aria-labelledby={`character-tab-${tab}`}
	>
		{#if tab === CHARACTER_TAB.features}
			<FeaturesPanel {layoutControls} />
		{:else if tab === CHARACTER_TAB.notes}
			<SegmentTabs
				ids={NOTES_TABS}
				active={notesTab}
				label={$_('combat.bio.notes')}
				labelOf={(id) => $_(`combat.notes.${id}`)}
				idPrefix="notes-tab-"
				controls="notes-body"
				onpick={(id) => combat.layout.pickColumnTab(NOTES_TABS, id)}
			/>
			<div id="notes-body" role="tabpanel" aria-labelledby={`notes-tab-${notesTab}`}>
				{#if notesTab === NOTES_TAB.cards}
					<CharacterCards bind:cards={c.play.cards} sessions={journalHeadings(c.play.notes)} />
				{:else}
					<CharacterJournal bind:value={c.play.notes} bind:cards={c.play.cards} />
				{/if}
			</div>
		{:else}
			{#if phone}
				<div class="about-who">
					{#if c.build.photo}
						<Portrait source={{ kind: 'stored', id: c.id, name: c.build.photo }} size={72} />
					{/if}
					<CharacterFacts {c} {s} />
				</div>
			{/if}
			<NoteLines
				heading={$_('combat.bio.story')}
				headingShown={false}
				bind:value={c.build.notes}
				empty={$_('combat.bio.storyEmpty')}
			/>
		{/if}
	</div>
</div>

<style>
	.character-panel {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.character-body {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
	.about-who {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
	}
</style>
