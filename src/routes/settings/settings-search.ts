/*
 * What Settings can be searched for: each setting by the words it is shown under, and where it stands. A
 * setting names its own row with `data-setting`, so a result lands on the row rather than on its section.
 */
import type { Translate } from '#lib/i18n/index.ts';
import { foldForSearch } from '#lib/util/search-fold.ts';
import {
	SETTINGS_SECTION_IDS,
	SETTINGS_SECTIONS,
	type SettingsPanel,
	type SettingsSection,
} from './sections';

export interface SettingEntry {
	/** The catalog key of the setting's name, and what its row carries as `data-setting`. */
	nameKey: string;
	/** The texts beside it, searched after the name. */
	aboutKeys: readonly string[];
	place: SettingsPanel | SettingsSection;
}

export const SETTING_ENTRIES: readonly SettingEntry[] = [
	{ nameKey: 'settings.language', aboutKeys: ['settings.languages.add'], place: 'general' },
	{
		nameKey: 'settings.general.reduceMotion',
		aboutKeys: ['settings.general.reduceMotionNote'],
		place: 'general',
	},
	{
		nameKey: 'settings.general.textSize',
		aboutKeys: ['settings.general.textSizeNote'],
		place: 'general',
	},
	{
		nameKey: 'settings.general.touchHold',
		aboutKeys: ['settings.general.touchHoldNote'],
		place: 'general',
	},
	{
		nameKey: 'settings.general.tabNames',
		aboutKeys: ['settings.general.tabNamesNote'],
		place: 'general',
	},
	{
		nameKey: 'settings.general.playMenu',
		aboutKeys: ['settings.general.playMenuNote'],
		place: 'general',
	},
	{ nameKey: 'settings.themes.title', aboutKeys: ['settings.themes.blurb'], place: 'themes' },
	{ nameKey: 'settings.general.editions', aboutKeys: [], place: 'rules' },
	{
		nameKey: 'settings.general.crit',
		aboutKeys: ['settings.general.critHint.classic', 'settings.general.critHint.loyal'],
		place: 'rules',
	},
	{ nameKey: 'settings.sources.title', aboutKeys: ['settings.sources.blurb'], place: 'sources' },
	{
		nameKey: 'settings.packs.title',
		aboutKeys: ['settings.packs.desc', 'settings.packs.mode'],
		place: 'updates',
	},
	{
		nameKey: 'settings.collisions.title',
		aboutKeys: ['settings.collisions.blurb'],
		place: 'collisions',
	},
	{
		nameKey: 'settings.health.title',
		aboutKeys: ['settings.health.blurb', 'settings.health.editingMode'],
		place: 'health',
	},
	{ nameKey: 'settings.plugins.title', aboutKeys: ['settings.plugins.desc'], place: 'plugins' },
	{ nameKey: 'settings.storage.title', aboutKeys: ['settings.storage.blurb'], place: 'data' },
	{ nameKey: 'settings.demo.title', aboutKeys: ['settings.demo.blurb'], place: 'data' },
	{ nameKey: 'settings.snapshots.title', aboutKeys: ['settings.snapshots.blurb'], place: 'data' },
	{ nameKey: 'settings.transfer.title', aboutKeys: ['settings.transfer.blurb'], place: 'data' },
	{
		nameKey: 'settings.table.title',
		aboutKeys: ['settings.table.blurb', 'settings.table.relayUrl'],
		place: 'table',
	},
];

export const sectionOfPlace = (place: SettingEntry['place']): SettingsSection | undefined =>
	SETTINGS_SECTION_IDS.find(
		(section) => section === place || SETTINGS_SECTIONS[section].some((panel) => panel === place),
	);

/** The settings the words lead to, those called so first. */
export function searchSettings(
	query: string,
	entries: readonly SettingEntry[],
	t: Translate,
): SettingEntry[] {
	const wanted = foldForSearch(query.trim());
	if (!wanted) return [];
	const says = (key: string) => foldForSearch(t(key)).includes(wanted);
	const named = entries.filter((entry) => says(entry.nameKey));
	const told = entries.filter((entry) => !named.includes(entry) && entry.aboutKeys.some(says));
	return [...named, ...told];
}
