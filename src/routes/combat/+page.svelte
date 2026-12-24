<script lang="ts">
	// Thin shell: state + logic live in ./combat-view-model.svelte.ts; pure helpers in
	// #lib/combat/helpers. Markup keeps bare names via reactive read-aliases; writes/binds go
	// through `combat.*`.
	import { onMount, tick, untrack } from 'svelte';
	import { FOCUSABLE } from '#lib/actions/trapFocus.ts';
	import { forgetUnsaved, putAsideUnsaved } from '#lib/character/left-unsaved.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { dragHandleZone } from 'svelte-dnd-action';
	import { dragMotion, touchHoldMs, NO_LIBRARY_TAB_STOPS } from '#lib/actions/dragMotion.ts';
	import { combat } from './combat-view-model.svelte';
	import { content } from '#lib/content/store.svelte.ts';
	import { saveCharacterGuarded, saveCharacterToStore } from '#lib/character/store.svelte.ts';
	import { detectPlatform, Platform } from '#lib/storage/platform.ts';
	import { deriveHealth } from '#lib/character/health.svelte.ts';
	import type { Character } from '#lib/character/schema.ts';
	import { onBeforeReload } from '#lib/content/reload.ts';
	import CombatMenus from './CombatMenus.svelte';
	import CombatRail from './blocks/CombatRail.svelte';
	import CombatStrip from './blocks/CombatStrip.svelte';
	import Abilities from './blocks/Abilities.svelte';
	import PanelCard from './blocks/PanelCard.svelte';
	import FormDialog from './blocks/FormDialog.svelte';
	import OptionQuestionDialog from './blocks/OptionQuestionDialog.svelte';
	import Loading from '#lib/components/Loading.svelte';
	import NoCharacter from '#lib/components/NoCharacter.svelte';
	import PendingEditBanner from './PendingEditBanner.svelte';
	import PluginNeeds from '#lib/components/PluginNeeds.svelte';
	import ColumnPlay from './narrow/ColumnPlay.svelte';
	import PhonePlay from './narrow/PhonePlay.svelte';
	import { playLayout, PLAY_LAYOUT } from './play-layout.svelte';
	import { CHARACTER_PANEL, CHARACTER_TABS } from './character-panel';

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

	const PANEL_SHORTCUTS = [
		'mine',
		'actions',
		'attacks',
		'spells',
		'inventory',
		'skills',
		'effects',
		'features',
		'notes',
	];

	async function jumpToPanel(event: KeyboardEvent): Promise<void> {
		if (
			!character ||
			event.defaultPrevented ||
			!event.ctrlKey ||
			event.shiftKey ||
			event.altKey ||
			event.metaKey ||
			document.querySelector('[aria-modal="true"]') ||
			combat.overlay
		)
			return;
		const digit = /^Digit([1-9])$/.exec(event.code)?.[1];
		const shortcut = digit ? PANEL_SHORTCUTS[Number(digit) - 1] : undefined;
		if (!shortcut) return;
		// Features and Notes are tabs of the Character panel: the key opens the tab, then the panel
		const characterTab = CHARACTER_TABS.find((tab) => tab === shortcut);
		if (characterTab) combat.layout.pickColumnTab(CHARACTER_TABS, characterTab);
		const panel = characterTab ? CHARACTER_PANEL : shortcut;
		const wide = playLayout.current === PLAY_LAYOUT.wide;
		if (wide) {
			const header = document.getElementById(`panel-title-${panel}`);
			const mine =
				panel === 'mine' ? document.querySelector<HTMLElement>('.rail-mine button') : null;
			const target = header ?? mine;
			if (!target) return;
			event.preventDefault();
			if (header?.getAttribute('aria-expanded') === 'false') header.click();
			target.focus();
			return;
		}
		const phone = playLayout.current === PLAY_LAYOUT.phone;
		const prefix = phone ? 'phone' : 'pane';
		const aliases: Record<string, string> = phone
			? { attacks: 'actions', inventory: 'items', [CHARACTER_PANEL]: 'bio' }
			: { attacks: 'actions' };
		const tab = document.getElementById(`${prefix}-tab-${aliases[panel] ?? panel}`);
		if (!tab) return;
		event.preventDefault();
		tab.click();
		await tick();
		const body = document.querySelector<HTMLElement>(`[data-panel="${panel}"]`);
		const control = body?.querySelector<HTMLElement>(FOCUSABLE);
		(control ?? tab).focus();
	}

	onMount(combat.load);
	// Expose the rich combat tray through the DiceTrayRequest seam while this route is mounted, so
	// a generic RollButton in a panel opens the real tray (not the instant-roll fallback).
	onMount(combat.registerTray);

	// A sheet can change with no action at all — content reloaded, a source or a plugin switched —
	// and the rules that follow a change (`#lib/play/settle.ts`) are asked again when it does. Every
	// action settles itself; nothing a verb does relies on this.
	$effect(() => {
		combat.outcomes.settle();
	});

	// A conditional ability's window opening is a thing that HAPPENS, and the sheet is where it is
	// noticed — the panel greys a closed one, which says nothing at the moment it opens.
	$effect(() => {
		combat.resources.noticeOpenedWindows();
	});

	// autosave play-state edits back to storage (debounced), so combat persists per character
	let saveTimer: ReturnType<typeof setTimeout>;
	// the character the pending timer would save: switching to another inside the debounce must save
	// this one now, or its last edit is cancelled along with the timer. The same character in a new
	// object is a fresh read of its file: the copy it replaces is stale, and writing it would make the
	// fresh one look edited elsewhere
	let pendingSave: Character | null = null;
	// macOS ends the app from the Dock, at a logout and at a shutdown without asking the page, and any
	// system may kill it, so on the desktop the edit is put aside as it is made. Not on the web: another
	// tab starting inside the debounce would write the copy back under this one's feet
	const keepsUnsavedCopy = detectPlatform() === Platform.Desktop;
	$effect(() => {
		const c = combat.character;
		if (pendingSave && pendingSave !== c) {
			clearTimeout(saveTimer);
			if (pendingSave.id !== c?.id) void saveCharacterGuarded(pendingSave);
			pendingSave = null;
		}
		if (!c) return;
		// deep-track play AND ui AND build — combat mutates all three (togglePin/panelColumns →
		// c.ui, togglePrepared → c.build.spells), and saveCharacterToStore writes the whole
		// character. Tracking only c.play would leave pin/prepared/layout edits with no save
		// scheduled → lost on restart.
		JSON.stringify(c.play);
		JSON.stringify(c.ui);
		JSON.stringify(c.build);
		clearTimeout(saveTimer);
		pendingSave = c;
		// untracked: the copy holds the whole character, and its `rev` moves with every save
		if (keepsUnsavedCopy) untrack(() => putAsideUnsaved(c));
		saveTimer = setTimeout(() => {
			pendingSave = null;
			void saveCharacterGuarded(c).then((landed) => {
				if (!landed || !keepsUnsavedCopy) return;
				// an edit made while this save ran put its copy aside under the `rev` the file has just
				// left behind, and the next start would refuse it: put it aside again under the new one
				if (pendingSave) putAsideUnsaved(pendingSave);
				else forgetUnsaved();
			});
		}, 800);
	});

	// flush the pending autosave before a manual refresh, so an unsaved edit survives the reload
	onMount(() =>
		onBeforeReload(async () => {
			clearTimeout(saveTimer);
			const c = combat.character;
			if (!c) return;
			// on the web the page may be gone before this save answers; the copy put aside is
			// written on the next start instead (`left-unsaved.ts`)
			putAsideUnsaved(c);
			await saveCharacterToStore(c);
			forgetUnsaved();
		}),
	);

	// Publish this character's derive-time issues to content-health. It must NOT clear on unmount:
	// the health panel lives in Settings — a different route — so wiping on leave would mean these
	// issues can never actually be read. The next derive overwrites them, and the panel labels
	// whose character they belong to; only "no character at all" clears.
	$effect(() => {
		const c = combat.character;
		const s = combat.sheet;
		if (c && s) deriveHealth.set(c.build.name, s.deriveIssues);
		else deriveHealth.clear();
	});
</script>

<svelte:head><title>{$_('nav.combat')} — Charnik</title></svelte:head>

<svelte:window onkeydown={jumpToPanel} />

{#if combat.noCharacter}
	<NoCharacter />
{:else if !sheet || !character}
	<Loading message={loadingMessage} error={content.error} />
{:else}
	{@const s = sheet}
	{@const c = character}
	<PendingEditBanner character={c} />
	{#if playLayout.current === PLAY_LAYOUT.phone}
		<!-- a finger: one tab at a time, the tab bar under the thumb (internals/ui.md ▸ A narrow window) -->
		<PhonePlay {c} {s} />
	{:else if playLayout.current === PLAY_LAYOUT.columns}
		<!-- a desktop window dragged small: the panels dealt into columns of tabs (internals/ui.md ▸
		     A narrow window) -->
		<ColumnPlay {c} {s} />
	{:else}
		<!-- the body scrolls under a rail that does not: the head and the log stay on screen
		     (work/play-layout.md ▸ COMBAT-RAIL) -->
		<div class="wide-play">
			<div class="wide-body scroll-steady">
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
								delayTouchStart: touchHoldMs(),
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
									<section
										class="panel-region"
										data-region
										aria-labelledby={`panel-title-${item.id}`}
									>
										<PanelCard pid={item.id} {c} {s} />
									</section>
								</div>
							{/each}
						</div>
					{/each}
				</section>
			</div>
			<CombatRail {c} {s} />
		</div>
	{/if}
	<CombatMenus />
	<FormDialog />
	<OptionQuestionDialog />
{/if}

<style>
	/* the window's height, split: the body scrolls on its own and the rail beside it never moves */
	.wide-play {
		display: grid;
		grid-template-columns: minmax(0, 1fr) clamp(340px, 30vw, 460px);
		height: 100%;
		min-height: 0;
	}
	/* positioned, so what is placed absolutely inside it scrolls inside it rather than lengthening the
	   page under the window */
	.wide-body {
		position: relative;
		container-type: inline-size;
		min-width: 0;
		overflow: auto;
		padding: var(--space-5);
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
	@container (max-width: 640px) {
		.panels {
			flex-direction: column;
		}
	}
</style>
