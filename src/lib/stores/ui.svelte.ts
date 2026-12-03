// Transient UI-layout state (not persisted, not domain data). `fullBleed` lets a view ask the shell
// for the whole viewport width (the 3-column editor / translate layouts) instead of the centred
// 1040px column. A route sets it while it needs the width and clears it on leave.
export const ui = $state({
	/** when true, `+layout`'s <main> drops its centred padding and spans full width. */
	fullBleed: false,
	/** Command-palette visibility. Lives here (not inside CommandPalette) so any trigger — the
	 *  Ctrl+K shortcut, the header search chip — opens the one palette. */
	commandPaletteOpen: false,
	/** The phone's play screen tucks the app's top bar away while it is mounted; pulling its sheet
	 *  down from the top draws the bar back, as a chat app's hidden archive (`work/play-layout.md` ▸
	 *  PHONE-PLAY). */
	topbarTucked: false,
	/** How far the bar has been pulled into view, in px, while the finger is still down. */
	topbarPull: 0,
	/** The bar was pulled far enough to stay until the sheet scrolls again. */
	topbarPulled: false,
});
