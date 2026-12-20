// Transient UI-layout state (not persisted, not domain data). `fullBleed` lets a view ask the shell
// for the whole viewport width (the 3-column editor / translate layouts) instead of the centred
// 1040px column. A route sets it while it needs the width and clears it on leave.
/** What the command palette searches: everything loaded (`Ctrl+K`), or what the open character
 *  has (`Ctrl+Shift+K`). */
export const PALETTE_SCOPE = { everything: 'everything', character: 'character' } as const;
export type PaletteScope = (typeof PALETTE_SCOPE)[keyof typeof PALETTE_SCOPE];

interface UiState {
	fullBleed: boolean;
	commandPaletteOpen: boolean;
	commandPaletteScope: PaletteScope;
	topbarTucked: boolean;
	topbarPull: number;
	topbarPulled: boolean;
}

export const ui = $state<UiState>({
	/** when true, `+layout`'s <main> drops its centred padding and spans full width. */
	fullBleed: false,
	/** Command-palette visibility. Lives here (not inside CommandPalette) so any trigger — the
	 *  Ctrl+K shortcut, the header search chip — opens the one palette. */
	commandPaletteOpen: false,
	commandPaletteScope: PALETTE_SCOPE.everything,
	/** The phone's play screen tucks the app's top bar away while it is mounted; pulling its sheet
	 *  down from the top draws the bar back, as a chat app's hidden archive (`internals/ui.md` ▸
	 *  A narrow window). */
	topbarTucked: false,
	/** The bar's shown height in px: the finger's, the scroll's, or the settle's after a pull. */
	topbarPull: 0,
	/** The bar was let go past half its height: it stays until the sheet scrolls it away. */
	topbarPulled: false,
});
