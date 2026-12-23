/*
 * How the play screen is laid out under a finger, as the player's settings (Settings ▸ General): whether
 * a tab says its name, and whether the app's top bar stays in sight.
 */

/** Open enums: a third way is a new case. A save holding one this build does not know reads as the first. */
export const TAB_NAMES = { shown: 'shown', hidden: 'hidden' } as const;
export type TabNames = (typeof TAB_NAMES)[keyof typeof TAB_NAMES];
export const TAB_NAMES_CHOICES: readonly TabNames[] = Object.values(TAB_NAMES);

export const PLAY_MENU = { tucked: 'tucked', pinned: 'pinned' } as const;
export type PlayMenu = (typeof PLAY_MENU)[keyof typeof PLAY_MENU];
export const PLAY_MENU_CHOICES: readonly PlayMenu[] = Object.values(PLAY_MENU);
