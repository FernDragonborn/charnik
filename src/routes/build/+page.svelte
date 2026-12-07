<script lang="ts">
	// Build / create (docs/internals/ui.md ▸ "The builder is a live sheet, not a form"): the character
	// as a LIVE SHEET on the left, and one choice at a time in the inspector on the right. Every
	// changeable thing on the sheet is a click that opens its choice; nothing is picked blind, because
	// the inspector shows what taking an option would do to the sheet before it is taken.
	//
	// A thin shell composing src/routes/build/blocks/*; each block reads the shared `build` view-model.
	// Shared builder CSS lives in #lib/styles/build.css (confined to `.build-page`); block-local CSS
	// stays scoped inside its block.
	import { goto, afterNavigate, beforeNavigate } from '$app/navigation';
	import { toast } from '#lib/toast/toast.ts';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { build } from './build-view-model.svelte';
	import { targetKey } from './inspector.svelte';
	import { loadCharacterBySlug } from '#lib/character/store.svelte.ts';
	import { findDraftOf, loadDraft } from '#lib/character/draft-repository.ts';
	import { getUserStorage } from '#lib/storage/provider.ts';
	import { onBeforeReload } from '#lib/content/reload.ts';
	import { content } from '#lib/content/store.svelte.ts';
	import { ui } from '#lib/stores/ui.svelte.ts';
	import { _ } from '#lib/i18n/index.ts';
	import Loading from '#lib/components/Loading.svelte';
	import '#lib/styles/build.css';
	import BuildHead from './blocks/BuildHead.svelte';
	import SheetOrigin from './blocks/SheetOrigin.svelte';
	import SheetAbilities from './blocks/SheetAbilities.svelte';
	import SheetVitals from './blocks/SheetVitals.svelte';
	import SheetClasses from './blocks/SheetClasses.svelte';
	import SheetDefenses from './blocks/SheetDefenses.svelte';
	import SheetAttacks from './blocks/SheetAttacks.svelte';
	import SheetSpells from './blocks/SheetSpells.svelte';
	import SheetResources from './blocks/SheetResources.svelte';
	import SheetSkills from './blocks/SheetSkills.svelte';
	import SheetFeats from './blocks/SheetFeats.svelte';
	import SheetInventory from './blocks/SheetInventory.svelte';
	import SheetStory from './blocks/SheetStory.svelte';
	import ReviewBar from './blocks/ReviewBar.svelte';
	import Inspector from './blocks/Inspector.svelte';

	const b = build;

	// the sheet + inspector need the whole viewport width; hand it back on the way out (ARCH: a way
	// in without a way out is a bug).
	$effect(() => {
		ui.fullBleed = true;
		return () => {
			ui.fullBleed = false;
		};
	});

	// Runs on first load AND every navigation (incl. a query-only change on this same route, which
	// doesn't remount): ?edit/?levelup=<slug> hydrates from that character, ?draft=<guid> resumes an
	// unfinished build; no param → a fresh draft (so "New character" after a level-up doesn't reopen
	// the last edit).
	afterNavigate(async ({ shallow, type }) => {
		if (shallow && type === 'goto') return;
		leaving = false;

		// The graph is loaded HERE rather than beside this in `onMount`, because hydrate needs it and
		// two unawaited starts race: `hydrate` subtracts the boosts the restored feat slots re-derive,
		// those slots come from the class's `asi_levels`, and with no graph the fallback levels hide a
		// slot the class really grants. Nothing is subtracted, the slot then adds its boost again, and
		// the character gains +2 every time it is opened.
		await build.load();
		const slug = page.url.searchParams.get('edit') || page.url.searchParams.get('levelup');
		const guid = page.url.searchParams.get('draft');
		const char = slug ? await loadCharacterBySlug(slug) : null;
		if (slug && !char) {
			// a level-up of a save that does not read is not a new blank character
			toast($_('roster.cannotOpen', { values: { name: slug } }), { description: $_('roster.cannotOpenBody') });

			void goto(resolve(''));

			return;
		}
		const record = guid ? await loadDraft(getUserStorage(), guid) : null;
		// an edit left half done reopens on its character, so a Save still writes that character
		const edited = char ?? (record?.of ? await loadCharacterBySlug(record.of) : null);
		if (edited) {
			build.hydrate(edited);
			const waiting = record?.of === edited.id ? record : await findDraftOf(getUserStorage(), edited.id);
			if (waiting) build.resumeEdit(waiting);
		} else if (record) build.hydrateDraft(record); // a new build, or an edit whose character is gone
		else build.reset(); // no draft by that id: deleted from another window, or hand-edited into nonsense
	});

	// Autosave. A half-built character is the thing people lose, and the two ways they lose it — a
	// crash and a closed tab — are the two no dialog can catch. Reading a deep snapshot is what
	// subscribes this to every field of the draft; the delay keeps a name being typed from becoming
	// one write per keystroke.
	const AUTOSAVE_DELAY_MS = 600;
	$effect(() => {
		$state.snapshot(b.draft);
		const timer = setTimeout(() => {
			// one settled change is one step of history, which is why this rides the same debounce: a
			// name being typed becomes one thing to take back rather than one per keystroke
			build.history.record();
			void build.drafts.persist();
		}, AUTOSAVE_DELAY_MS);
		return () => clearTimeout(timer);
	});
	// a reload, a closing window or a folder move inside the delay writes the draft first
	$effect(() => onBeforeReload(build.drafts.persist));

	// Ctrl/Cmd+Z and Ctrl+Shift+Z / Ctrl+Y over the whole draft. Bound to the physical key (`code`),
	// and deliberately NOT taken from a text field: a caret in the name box has the browser's own
	// undo stack, which is the right one while you are typing in it.
	$effect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
			if (event.target instanceof Element && event.target.closest('input, textarea')) return;
			const redo = event.code === 'KeyY' || event.code === 'KeyZ' && event.shiftKey;
			if (!redo && event.code !== 'KeyZ') return;
			event.preventDefault();
			if (redo) build.history.redo();
			else build.history.undo();
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	});

	// Leaving needs no question: an edit or a level-up with changes in it is a draft of its character,
	// waiting on the roster and the play screen as a new build waits on the roster. A change still
	// inside the autosave's delay is written on the way out.
	let leaving = false;
	beforeNavigate(() => {
		if (leaving) return;
		build.history.record();
		void build.drafts.persist();
	});

	// dropping the edit removes its draft; the character stays as it was saved
	async function discardEdit(): Promise<void> {
		await build.drafts.discard();
		leaving = true;
		void goto(resolve(`combat`));
	}

	// Under the stacked layout of a phone (the media query below) the inspector sits under the whole
	// sheet, so a press that opens it showed nothing at all: a NEW target brings it into view. Between
	// that and 1100px it is a drawer over the sheet instead, and needs no scroll.
	const STACKED_QUERY = '(max-width: 640px)';
	let inspectorEl = $state<HTMLElement>();
	// undefined until the first run: whatever the page opens on by itself is not a press
	let shownKey: string | null | undefined;
	$effect(() => {
		const target = build.inspector.target;
		const key = target ? targetKey(target) : null;
		const opened = shownKey !== undefined && key !== null && key !== shownKey;
		shownKey = key;
		if (opened && inspectorEl && matchMedia(STACKED_QUERY).matches)
			inspectorEl.scrollIntoView({ block: 'start' });
	});

	async function create() {
		const wasEdit = Boolean(build.edit);
		const id = await build.save();
		if (!id) return;
		// a save that only navigates leaves the player guessing whether it took — the failure path has
		// said so all along, and the success path said nothing (playtest feedback)
		toast.success($_(wasEdit ? 'build.notice.saved' : 'build.notice.created'));
		leaving = true;
		void goto(resolve(`combat`));
	}
</script>

<svelte:head><title>{$_('nav.build')} — Charnik</title></svelte:head>

{#if !build.graph}
	<!-- A content-load failure was silent here (empty pickers) — surface it like other views. The gate
	     is a MISSING graph, not `content.error`: a FAILED REFRESH leaves the working graph in place and
	     sets the error beside it, and blanking the builder mid-build over a transient listing failure
	     is the one screen a user cannot afford to lose. The error still renders, as a reason. -->
	<Loading error={content.error} />
{:else}
	<section class="page build-page">
		<BuildHead />

		<div class="split">
			<div class="sheet scrolly">
				<SheetOrigin />
				<SheetAbilities />
				<SheetVitals />
				<SheetClasses />
				<SheetDefenses />
				<SheetAttacks />
				<SheetSpells />
				<SheetResources />
				<!-- Skills at full width left a wide hole down its middle: 18 rows in two columns simply
				     do not need 690px. Paired with the feat slots, which are few and short, the leftover
				     room lands BELOW the shorter card instead of inside the taller one. -->
				<div class="sheet-pair">
					<SheetSkills />
					<SheetFeats />
				</div>
				<SheetInventory />
				<SheetStory />
				<ReviewBar create={create} discard={discardEdit} />
			</div>

			{#if b.inspector.target}
				<!-- the drawer's scrim, shown only where the inspector is a drawer: a press on the sheet
				     beside it closes it, as Escape does from inside -->
				<div class="drawer-scrim" aria-hidden="true" onclick={() => b.inspector.close()}></div>
			{/if}
			<aside
				class="inspector scrolly"
				class:open={!!b.inspector.target}
				bind:this={inspectorEl}
				aria-label={$_('build.inspector.label')}
			>
				<Inspector />
			</aside>
		</div>
	</section>
{/if}


<style>
	/* the page owns the viewport height; each pane scrolls on its own (min-height:0), so the sheet
	   can be long without pushing the inspector off-screen. */
	.build-page {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
	}
	.split {
		display: grid;
		/* The inspector holds a list AND a full compendium article, so a fixed width is wrong at both
		   ends: it was cramped on a wide screen and would crowd the sheet on a narrow one. It takes a
		   share of the window instead, floored so the article never squeezes and capped so the sheet
		   never becomes the smaller pane. */
		grid-template-columns: minmax(0, 1fr) clamp(520px, 40vw, 880px);
		gap: var(--space-4);
		flex: 1;
		min-height: 0;
	}
	.sheet {
		display: flex;
		flex-direction: column;
		gap: var(--space-3-5);
		overflow: auto;
		min-height: 0;
		padding-inline-end: var(--space-1);
	}
	/* skills is the taller and denser of the two, so it takes the larger share; `start` keeps the
	   short card short instead of stretching it to match. */
	.sheet-pair {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
		gap: var(--space-3-5);
		align-items: start;
	}
	@media (max-width: 900px) {
		/* minmax(0, …) rather than a bare 1fr: a bare one floors at the track's min-content, so the
		   widest card in the pair set a floor the phone viewport could not meet and the whole sheet
		   overflowed sideways. */
		.sheet-pair {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	/* A fixed-height box, NOT a scroll container: a wheel goes to the innermost scrollable ancestor
	   under the pointer, so a scrolling column around a scrolling list makes "scroll the inspector"
	   unreachable wherever the list happens to be (ui.md §1). Exactly one region inside the pane
	   scrolls, and the pane picks which. */
	.inspector {
		border-inline-start: var(--border-thin) solid var(--color-border);
		background: var(--color-bg);
		overflow: hidden;
		min-height: 0;
		padding-inline-start: var(--space-4);
	}

	.drawer-scrim {
		display: none;
	}
	/* between a phone and ~1100px the sheet takes the whole width and a choice opens the inspector as a
	   drawer from the end edge, over the sheet; at rest, with nothing chosen, there is no drawer */
	@media (min-width: 641px) and (max-width: 1100px) {
		.split {
			grid-template-columns: minmax(0, 1fr);
		}
		.inspector {
			position: fixed;
			inset-block: 0;
			inset-inline-end: 0;
			z-index: 40;
			width: min(480px, 100vw);
			padding: var(--space-4);
			box-shadow: var(--shadow-2);
			display: none;
		}
		.inspector.open {
			display: block;
		}
		.drawer-scrim {
			display: block;
			position: fixed;
			inset: 0;
			z-index: 39;
			background: var(--color-overlay);
		}
	}
	/* on a phone the inspector can't hold a list and a diff beside the sheet — it moves below, still a
	   full pane rather than a squeezed column */
	@media (max-width: 640px) {
		.build-page {
			height: auto;
		}
		.split {
			grid-template-columns: minmax(0, 1fr);
		}
		.sheet,
		.inspector {
			overflow: visible;
		}
		.inspector {
			border-inline-start: 0;
			border-top: var(--border-thin) solid var(--color-border);
			padding-inline-start: 0;
			padding-top: var(--space-4);
		}
	}
</style>
