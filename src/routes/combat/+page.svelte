<script lang="ts">
	// Thin shell: state + logic live in ./state.svelte.ts (the `combat` view-model);
	// pure helpers in #lib/combat/helpers. Markup keeps bare names via reactive read-aliases;
	// writes/binds go through `combat.*`.
	import { onMount } from 'svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { dragHandleZone } from 'svelte-dnd-action';
	import { dragMotion, TOUCH_HOLD_MS, NO_LIBRARY_TAB_STOPS } from '#lib/actions/dragMotion.ts';
	import { combat } from './combat-view-model.svelte';
	import { content } from '#lib/content/store.svelte.ts';
	import { saveCharacterGuarded, saveCharacterToStore } from '#lib/character/store.svelte.ts';
	import { deriveHealth } from '#lib/character/health.svelte.ts';
	import type { Character } from '#lib/character/schema.ts';
	import { onBeforeReload } from '#lib/content/reload.ts';
	import CombatMenus from './CombatMenus.svelte';
	import Hero from './blocks/Hero.svelte';
	import Controls from './blocks/Controls.svelte';
	import Turnbar from './blocks/Turnbar.svelte';
	import TimeSkip from './blocks/TimeSkip.svelte';
	import Playbar from './blocks/Playbar.svelte';
	import CombatStrip from './blocks/CombatStrip.svelte';
	import Abilities from './blocks/Abilities.svelte';
	import PanelCard from './blocks/PanelCard.svelte';
	import FormDialog from './blocks/FormDialog.svelte';
	import OptionQuestionDialog from './blocks/OptionQuestionDialog.svelte';
	import Loading from '#lib/components/Loading.svelte';
	import NoCharacter from '#lib/components/NoCharacter.svelte';
	import PluginNeeds from '#lib/components/PluginNeeds.svelte';
	import ColumnPlay from './narrow/ColumnPlay.svelte';
	import PhonePlay from './narrow/PhonePlay.svelte';
	import { playLayout, PLAY_LAYOUT } from './play-layout.svelte';

	// The page is a thin shell: it renders the area blocks and owns only the draggable panel grid
	// (which needs the dnd wiring). Everything else lives in the `combat` view-model + blocks/.
	const character = $derived(combat.character);
	const sheet = $derived(combat.sheet);
	// The sheet can't compute until content is loaded, so while the graph is still null the wait is
	// really about content, not the sheet — say so instead of the misleading "computing your sheet".
	const loadingMessage = $derived($_(content.graph ? 'loading.sheet' : 'loading.content'));
	const columns = $derived(combat.layout.columns);
	const flipDurationMs = combat.layout.flipDurationMs;
	const { dndConsider, dndFinalize } = combat.layout;

	onMount(combat.load);
	// D8: expose the rich combat tray through the DiceTrayRequest seam while this route is mounted,
	// so a generic RollButton in a panel opens the real tray (not the instant-roll fallback).
	onMount(combat.registerTray);

	// A sheet can change with no action at all — content reloaded, a source or a plugin switched —
	// and the rules that follow a change (`#lib/play/settle.ts`) are asked again when it does. Every
	// action settles itself; nothing a verb does relies on this.
	$effect(() => {
		combat.outcomes.settle();
	});

	// A conditional ability's window opening is a thing that HAPPENS, and the sheet is where it is
	// noticed — the panel already greys a closed one, but nothing said when it stopped being closed.
	$effect(() => {
		combat.resources.noticeOpenedWindows();
	});

	// autosave play-state edits back to storage (debounced), so combat persists per character
	let saveTimer: ReturnType<typeof setTimeout>;
	// the character the pending timer would save: switching to another inside the debounce must save
	// this one now, or its last edit is cancelled along with the timer
	let pendingSave: Character | null = null;
	$effect(() => {
		const c = combat.character;
		if (pendingSave && pendingSave !== c) {
			clearTimeout(saveTimer);
			void saveCharacterGuarded(pendingSave);
			pendingSave = null;
		}
		if (!c) return;
		// BUG-2: deep-track play AND ui AND build — combat mutates all three (togglePin/panelColumns →
		// c.ui, togglePrepared → c.build.spells), and saveCharacterToStore writes the whole character.
		// Tracking only c.play meant pin/prepared/layout edits never scheduled a save → lost on restart.
		JSON.stringify(c.play);
		JSON.stringify(c.ui);
		JSON.stringify(c.build);
		clearTimeout(saveTimer);
		pendingSave = c;
		saveTimer = setTimeout(() => {
			pendingSave = null;
			void saveCharacterGuarded(c);
		}, 800);
	});

	// flush the pending autosave before a manual refresh, so an unsaved edit survives the reload
	onMount(() =>
		onBeforeReload(async () => {
			clearTimeout(saveTimer);
			if (combat.character) await saveCharacterToStore(combat.character);
		}),
	);

	// Publish this character's derive-time issues to content-health (SPEC10). It must NOT clear on
	// unmount: the health panel lives in Settings — a different route — so wiping on leave meant these
	// issues could never actually be read. The next derive overwrites them, and the panel labels whose
	// character they belong to; only "no character at all" clears.
	$effect(() => {
		const c = combat.character;
		const s = combat.sheet;
		if (c && s) deriveHealth.set(c.build.name, s.deriveIssues);
		else deriveHealth.clear();
	});
</script>

<svelte:head><title>{$_('nav.combat')} — Charnik</title></svelte:head>

{#if combat.noCharacter}
	<NoCharacter />
{:else if !sheet || !character}
	<Loading message={loadingMessage} error={content.error} />
{:else}
	{@const s = sheet}
	{@const c = character}
	{#if playLayout.current === PLAY_LAYOUT.phone}
		<!-- a finger: one tab at a time, the tab bar under the thumb (work/play-layout.md ▸ PHONE-PLAY) -->
		<PhonePlay {c} {s} />
	{:else if playLayout.current === PLAY_LAYOUT.columns}
		<!-- a desktop window dragged small: the panels dealt into columns of tabs (work/play-layout.md ▸
		     NARROW-DESKTOP) -->
		<ColumnPlay {c} {s} />
	{:else}
		<Hero {c} {s} />

		<Controls {c} />

		<!-- the turn/time bar and the last-roll strip share ONE row: both are one-line status strips, and
	     stacked they left a wide empty band down the middle of an already-crowded screen -->
		<div class="statusrow" data-region>
			{#if c.play.inCombat}
				<Turnbar {c} />
			{:else}
				<TimeSkip />
			{/if}
			<Playbar />
		</div>

		<PluginNeeds issues={s.deriveIssues} />

		<CombatStrip {s} />

		<Abilities {s} />

		<section class="panels">
			{#each columns as col, ci (ci)}
				<div
					class="panel-column"
					use:dragMotion
					use:dragHandleZone={{
						items: col,
						type: 'panel',
						// on a finger a drag is TAKEN, not started: hold still and the row becomes yours to move.
						// The wait is shown by `dragMotion`'s ring and must stay its two halves added up.
						delayTouchStart: TOUCH_HOLD_MS,
						flipDurationMs,
						dropTargetStyle: {},
						...NO_LIBRARY_TAB_STOPS,
						// The floating card keeps the size it is given. Left on, the library resizes it into
						// whatever slot it is currently over — and these panels are wildly different heights, so
						// the background kept collapsing and re-growing under text that stayed put.
						morphDisabled: true,
						// …and what it is given is CAPPED: a full-height clone of Skills is taller than the
						// viewport, which made it impossible to aim, and a clone cut down to its title bar left
						// the question of what you were carrying unanswered. The class caps and fades it
						// (`styles/components.css`) — enough panel to recognise, never more than a hand carries.
						transformDraggedElement: (el) => el?.classList.add('dragging-panel'),
					}}
					onconsider={(e) => dndConsider(ci, e)}
					onfinalize={(e) => dndFinalize(ci, e)}
				>
					{#each col as item (item.id)}
						<!-- the library makes each card a list item, so the landmark is a section inside it: a panel
					     is reached by its name, not as "item 3 of 6" -->
						<div class="card">
							<section class="panel-region" data-region aria-labelledby={`panel-title-${item.id}`}>
								<PanelCard pid={item.id} {c} {s} />
							</section>
						</div>
					{/each}
				</div>
			{/each}
		</section>
	{/if}
	<CombatMenus />
	<FormDialog />
	<OptionQuestionDialog />
{/if}

<style>
	/* one line: whichever bar is showing takes the space it needs, the last roll takes the rest */
	.statusrow {
		display: flex;
		align-items: stretch;
		flex-wrap: wrap;
		gap: var(--space-2-5);
		margin-bottom: var(--space-4-25);
	}
	.statusrow > :global(:first-child:not(:last-child)) {
		flex: 1 1 320px;
	}
	/* .combat-bar carries its own 12px bottom margin for the stacked case; inside this row it would
	   end the bar's box 12px above the strip beside it and read as two different heights */
	.statusrow > :global(.combat-bar) {
		margin-bottom: 0;
	}
	/* Two flex columns (not multicol): drag-safe with svelte-dnd-action, packs tight
	   top-to-bottom so a block's height never bumps another into the next column. */
	.panels {
		display: flex;
		gap: var(--space-4-25);
		align-items: stretch;
	}
	/* stretch + min-height so the whole column (incl. empty tail below the last card)
	   is inside the dndzone → a panel can be dropped anywhere in the other column. */
	.panel-column {
		flex: 1;
		min-width: 0;
		min-height: 160px;
		display: flex;
		flex-direction: column;
		gap: var(--space-4-25);
	}
	@media (max-width: 760px) {
		.panels {
			flex-direction: column;
		}
	}
</style>
