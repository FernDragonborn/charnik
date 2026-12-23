/** Settings in the order a player asks: how it looks, how the table plays, which books, and the
 *  program itself. Each section holds the panels named under it, and a link may name either. */
export const SETTINGS_SECTIONS = {
	look: ['general', 'themes'],
	rules: [],
	books: ['sources', 'updates', 'collisions', 'health', 'plugins'],
	app: ['data', 'table', 'about'],
} as const;
export type SettingsSection = keyof typeof SETTINGS_SECTIONS;
export type SettingsPanel = (typeof SETTINGS_SECTIONS)[SettingsSection][number];

export const SETTINGS_SECTION_IDS = Object.keys(SETTINGS_SECTIONS) as SettingsSection[];

export interface SettingsPlace {
	section: SettingsSection;
	/** the panel inside it the link asked for, to scroll to */
	panel: SettingsPanel | null;
}

/** Where `?tab=` leads; null when it names nothing here. */
export function settingsPlace(tab: string | null): SettingsPlace | null {
	for (const section of SETTINGS_SECTION_IDS) {
		if (section === tab) return { section, panel: null };
		const panel = SETTINGS_SECTIONS[section].find((id) => id === tab);
		if (panel) return { section, panel };
	}
	return null;
}

export const settingsPanelId = (panel: SettingsPanel): string => `settings-${panel}`;
