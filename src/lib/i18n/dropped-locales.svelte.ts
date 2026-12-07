/*
 * The languages installed right now: the built-in catalogs plus every one dropped into `locales/` in
 * the data folder, as reactive state the switchers list. Desktop finds the files at start; on either
 * platform Settings ▸ General adds one from a picked file, written into the same folder through the
 * `Storage` seam (IndexedDB on the web), and removes it again.
 */
import { addMessages } from 'svelte-i18n';
import type { Storage } from '#lib/storage/types.ts';
import { logger } from '#lib/diag/logger.ts';
import { app } from '#lib/stores/app.svelte.ts';
import { FALLBACK_LOCALE, LOCALES, type LocaleMeta } from './index';
import { readCatalog, type CatalogProblem, type DroppedCatalog } from './dropped-catalog';

const LOCALES_DIR = 'locales';
const fileOf = (id: string): string => `${LOCALES_DIR}/${id}.json`;

export const installedLocales = $state<LocaleMeta[]>([...LOCALES]);

export const isDroppedLocale = (id: string): boolean =>
	!LOCALES.some((builtIn) => builtIn.id === id);

function install(catalog: DroppedCatalog): void {
	addMessages(catalog.meta.id, catalog.messages);
	const at = installedLocales.findIndex((known) => known.id === catalog.meta.id);
	if (at === -1) installedLocales.push(catalog.meta);
	else installedLocales[at] = catalog.meta;
}

export async function loadDroppedLocales(storage: Storage): Promise<void> {
	let entries;
	try {
		entries = await storage.list(LOCALES_DIR);
	} catch {
		return; // no folder yet: nothing dropped in
	}
	for (const entry of entries) {
		if (entry.isDir || !entry.name.endsWith('.json')) continue;
		try {
			const catalog = readCatalog(entry.name, await storage.read(entry.path));
			if (typeof catalog === 'string')
				logger.warn('locale: skipped', { file: entry.name, problem: catalog });
			else install(catalog);
		} catch (error) {
			logger.warn('locale: unreadable', { file: entry.name, error: String(error) });
		}
	}
}

/** Add a picked catalog: kept as written in `locales/`, then installed. */
export async function addLocaleFile(
	storage: Storage,
	fileName: string,
	text: string,
): Promise<DroppedCatalog | CatalogProblem> {
	const catalog = readCatalog(fileName, text);
	if (typeof catalog === 'string') return catalog;
	await storage.mkdir(LOCALES_DIR);
	await storage.write(fileOf(catalog.meta.id), text);
	install(catalog);
	return catalog;
}

/** The way out: the file goes, the language leaves the switchers, and a UI in it returns to English. */
export async function removeLocale(storage: Storage, id: string): Promise<void> {
	if (!isDroppedLocale(id)) return;
	await storage.remove(fileOf(id));
	const at = installedLocales.findIndex((known) => known.id === id);
	if (at !== -1) installedLocales.splice(at, 1);
	if (app.activeLocale === id) app.activeLocale = FALLBACK_LOCALE;
}
