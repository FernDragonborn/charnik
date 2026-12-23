// App-level reactive state (pinned frontend convention, see docs/plan.md P1).
// Live-switchable with no reload. A saved character is bound to its OWN system (stored in its
// JSON); the system a NEW character is built under is chosen on the Build page (draft.system).
//
// Persisted across reloads in localStorage (standalone/offline-safe, same pattern as
// content/sources.svelte.ts): the chosen theme, UI locale, shown editions and the motion setting survive a page
// reload / app restart. Loaded synchronously at module init so the very first paint (and
// startI18n in +layout.ts) already uses the saved locale/theme.

import { PLAY_MENU, TAB_NAMES, type PlayMenu, type TabNames } from '#lib/util/phone-screen.ts';
import { firstLocale } from '#lib/i18n/index.ts';
import { SYSTEMS } from '#lib/content/schemas.ts';
import { CRIT_METHOD, type CritMethod } from '#lib/rules/dice.ts';
import { readStored, writeStored } from '#lib/util/persist.ts';
import { REDUCE_MOTION, type ReduceMotion } from '#lib/util/motion.ts';
import { TOUCH_HOLD, type TouchHold } from '#lib/util/touch-hold.ts';
import { TEXT_SIZE, type TextSize } from '#lib/util/text-size.ts';
import type { CustomTheme } from '#lib/styles/customThemes.ts';
import {
	DEFAULT_THEME_CHOICE,
	migrateThemeChoice,
	type ThemeChoice,
} from '#lib/styles/theme-choice.ts';
import { AUDIENCE, RELAY_MODE, type Audience, type RelaySetting } from '#lib/table-link/types.ts';

/** Derived from the content-schema SYSTEMS list — ONE source of truth for the editions. */
export type SystemId = (typeof SYSTEMS)[number];
export type ThemeId = 'light' | 'dark' | (string & {});

interface AppState extends ThemeChoice {
	/** Editions currently shown in the compendium/search. When more than one is active,
	 *  lists show each row's edition tag; with a single edition it's redundant (hidden). The
	 *  system a NEW character is built under is picked ON the build page (draft.system), not here. */
	activeEditions: SystemId[];
	/** UI locale; content falls back to EN when a translation is missing. */
	activeLocale: string;
	/** User-authored themes (token overrides), injected at runtime as `[data-theme=id]` and selectable
	 *  like the built-ins. The source of truth is the `themes/` files; this mirrors them (a fast cache
	 *  that avoids a first-paint flash). Managed on Settings ▸ Themes. */
	customThemes: CustomTheme[];
	/** Bundled-theme ids already seeded to disk once, so a deleted bundled theme (Dracula/…) doesn't
	 *  come back — but a NEW bundled theme in a later release still seeds. */
	seededBundledIds: string[];
	/** "I am editing content right now": mutes the two startup review prompts and re-stamps a
	 *  hand-edited file's hash instead of asking (`content/review.svelte.ts`). Off by default, and
	 *  reachable in Settings ▸ Content health so the modal's "don't ask again" is not a door that
	 *  locks behind you. */
	contentEditingMode: boolean;
	/** How a crit doubles damage — RAW *classic* by default, *loyal* for tables that prefer a floor
	 *  to a second swing (PLAN §9). A rule option rather than a preference: it changes numbers, so it
	 *  is also overridable per roll in the roller, where the table's ruling actually happens. */
	critMethod: CritMethod;
	/** Whether anything moves by itself: follow the system, or overrule it (`util/motion.ts`). It
	 *  stands over every per-character choice of an animation — that choice is kept, and not played. */
	reduceMotion: ReduceMotion;
	/** How long a finger holds before a row is taken (`util/touch-hold.ts`). */
	touchHold: TouchHold;
	/** How large the type is drawn on this device (`util/text-size.ts`). */
	textSize: TextSize;
	/** Whether a tab of the phone's play screen says its name, and whether the app's top bar stays in
	 *  sight there (`util/phone-screen.ts`). */
	tabNames: TabNames;
	playMenu: PlayMenu;
	/** Which relay servers a table THIS app opens is reached through (`table-link/types.ts`). A
	 *  GM's choice: a player's app follows the invitation it was handed. */
	tableRelay: RelaySetting;
	/** Whoever opens a table on this device has seen how players will reach it and said so once:
	 *  the first Open asks, every later one opens on the setting it left. */
	tableRelayConfirmed: boolean;
	/** Who a player's rolls go to in the table's log, and who a GM's do (`table-link.md` ▸ The
	 *  table's log): a player's go to the table and a GM's to nobody else, until switched. */
	tablePlayerRollsTo: Audience;
	tableGmRollsTo: Audience;
	/** The folder the first run started in, while the Roster still says so (`work/release.md` ▸ the
	 *  first run asks nothing); null once the player put the line away, and on every later install. */
	dataFolderNotice: string | null;
	/** Where the player moved the border between the wide rail's head and its log, in px; null
	 *  while the head keeps its own height (`combat/blocks/RailSplitter.svelte`). */
	railHeadHeight: number | null;
	/** The characters opened lately, newest first — the order Sit as offers them in. */
	recentCharacters: string[];
}

const STORAGE_KEY = 'charnik:app';

function defaults(): AppState {
	return {
		activeEditions: [...SYSTEMS],
		activeLocale: firstLocale(typeof window === 'undefined' ? [] : window.navigator.languages),
		...DEFAULT_THEME_CHOICE,
		customThemes: [],
		seededBundledIds: [],
		contentEditingMode: false,
		critMethod: CRIT_METHOD.classic,
		reduceMotion: REDUCE_MOTION.system,
		touchHold: TOUCH_HOLD.standard,
		textSize: TEXT_SIZE.standard,
		tabNames: TAB_NAMES.shown,
		playMenu: PLAY_MENU.tucked,
		tableRelay: { mode: RELAY_MODE.n0 },
		tableRelayConfirmed: false,
		tablePlayerRollsTo: AUDIENCE.table,
		tableGmRollsTo: AUDIENCE.gm,
		dataFolderNotice: null,
		railHeadHeight: null,
		recentCharacters: [],
	};
}

function load(): AppState {
	const base = defaults();
	// Merge over defaults so a partial / older snapshot never leaves a field undefined.
	const saved = readStored<Partial<AppState> & { theme?: ThemeId }>(STORAGE_KEY);
	if (!saved) return base;
	const { theme, ...rest } = saved;
	const customThemes = Array.isArray(saved.customThemes) ? saved.customThemes : base.customThemes;
	return {
		...base,
		// a save from before the mode held one `theme` (`theme-choice.ts` ▸ migrateThemeChoice)
		...(saved.themeMode ? {} : migrateThemeChoice(theme, customThemes)),
		...rest,
		// never persist an empty edition set (would hide all content) — fall back to both
		activeEditions: saved.activeEditions?.length ? saved.activeEditions : base.activeEditions,
		// a corrupt / legacy snapshot may carry a non-array here; force arrays so the theme injector
		// (and its layout $effect) can never throw on iterate — a throw there kills page reactivity.
		customThemes,
		seededBundledIds: Array.isArray(saved.seededBundledIds)
			? saved.seededBundledIds
			: base.seededBundledIds,
		recentCharacters: Array.isArray(saved.recentCharacters)
			? saved.recentCharacters
			: base.recentCharacters,
	};
}

export const app = $state<AppState>(load());

function persist(): void {
	writeStored(STORAGE_KEY, {
		activeEditions: app.activeEditions,
		activeLocale: app.activeLocale,
		themeMode: app.themeMode,
		lightTheme: app.lightTheme,
		darkTheme: app.darkTheme,
		customThemes: app.customThemes,
		seededBundledIds: app.seededBundledIds,
		contentEditingMode: app.contentEditingMode,
		critMethod: app.critMethod,
		reduceMotion: app.reduceMotion,
		touchHold: app.touchHold,
		textSize: app.textSize,
		tabNames: app.tabNames,
		playMenu: app.playMenu,
		tableRelay: app.tableRelay,
		tableRelayConfirmed: app.tableRelayConfirmed,
		tablePlayerRollsTo: app.tablePlayerRollsTo,
		tableGmRollsTo: app.tableGmRollsTo,
		dataFolderNotice: app.dataFolderNotice,
		railHeadHeight: app.railHeadHeight,
		recentCharacters: app.recentCharacters,
	});
}

// Auto-save whenever any field changes. `$effect.root` lets a module-level singleton own an effect
// outside a component; reading the fields inside subscribes the effect to them.
if (typeof window !== 'undefined') {
	$effect.root(() => {
		$effect(persist);
	});
}

/** Is a content row visible under the current edition filter? True when ANY of its editions is
 *  active. Pass the row's STAMPED `systems` (from the file's `#content-systems:` header / pack
 *  default), not the raw `data.systems` column — SRD files declare editions in the header, so the
 *  column is absent and would filter everything out. */
export function inActiveEdition(systems: string[]): boolean {
	// membership test over external strings — widen the known-good array rather than assert `s` is a
	// SystemId (an unsound narrowing cast on arbitrary content input).
	return systems.some((s) => (app.activeEditions as readonly string[]).includes(s));
}
