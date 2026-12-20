/** The Character panel's tabs, and the Notes tab's own two. Their order is the order they stand in,
 *  and each list is the key the open tab is remembered under (`PanelLayout.activeColumnTab`). */
export const CHARACTER_TAB = { features: 'features', notes: 'notes', story: 'story' } as const;
export const CHARACTER_TABS = Object.values(CHARACTER_TAB);
export type CharacterTab = (typeof CHARACTER_TABS)[number];

export const NOTES_TAB = { journal: 'journal', cards: 'cards' } as const;
export const NOTES_TABS = Object.values(NOTES_TAB);

/** The one panel that holds what is read about the character, where Features and Notes stood. */
export const CHARACTER_PANEL = 'character';
/** The panel ids a stored layout may still hold, and the panel that took their place. */
export const PANEL_RENAMED: Readonly<Record<string, string>> = {
	features: CHARACTER_PANEL,
	notes: CHARACTER_PANEL,
};
