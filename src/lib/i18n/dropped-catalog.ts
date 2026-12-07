/*
 * A language catalog the player drops in: one `<id>.json` under `locales/` in the data folder, the same
 * shape as the built-in `locales/en.json`, naming itself under `locale.name`. Its strings are untrusted:
 * every `{@html}` of one already goes through `sanitizeHtml`, and a message that does not parse as ICU
 * is dropped here — formatting it later would throw inside whatever screen asked for it. A key it
 * leaves out falls back to English, key by key. Pure: the reading and installing is
 * `dropped-locales.svelte.ts`.
 */
import { getMessageFormatter } from 'svelte-i18n';
import { dirFor, LOCALES, type LocaleMeta } from './index';

export type CatalogMessages = { [key: string]: string | CatalogMessages };

export interface DroppedCatalog {
	meta: LocaleMeta;
	messages: CatalogMessages;
	/** How many strings were dropped because they do not parse. */
	dropped: number;
}

export const CATALOG_PROBLEM = {
	badName: 'badName',
	builtIn: 'builtIn',
	notJson: 'notJson',
	empty: 'empty',
} as const;
export type CatalogProblem = (typeof CATALOG_PROBLEM)[keyof typeof CATALOG_PROBLEM];

/** A BCP-47-shaped id from a file name: `de.json`, `pt-BR.json`. */
export function localeIdOf(fileName: string): string | null {
	const id = fileName.replace(/\.json$/i, '');
	return /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(id) ? id : null;
}

const parses = (message: string, id: string): boolean => {
	try {
		getMessageFormatter(message, id);
		return true;
	} catch {
		return false; // the caller counts it and says how many
	}
};

/** Keep the strings and objects that make a catalog, dropping every message that does not parse. */
function cleanMessages(
	raw: unknown,
	id: string,
): { messages: CatalogMessages; kept: number; dropped: number } {
	const messages: CatalogMessages = {};
	let kept = 0;
	let dropped = 0;
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { messages, kept, dropped };
	for (const [key, value] of Object.entries(raw)) {
		if (typeof value === 'string') {
			if (parses(value, id)) {
				messages[key] = value;
				kept++;
			} else dropped++;
		} else if (value && typeof value === 'object') {
			const inner = cleanMessages(value, id);
			if (inner.kept) messages[key] = inner.messages;
			kept += inner.kept;
			dropped += inner.dropped;
		}
	}
	return { messages, kept, dropped };
}

export function readCatalog(fileName: string, text: string): DroppedCatalog | CatalogProblem {
	const id = localeIdOf(fileName);
	if (!id) return CATALOG_PROBLEM.badName;
	if (LOCALES.some((builtIn) => builtIn.id === id)) return CATALOG_PROBLEM.builtIn;
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch {
		return CATALOG_PROBLEM.notJson;
	}
	const { messages, kept, dropped } = cleanMessages(raw, id);
	if (!kept) return CATALOG_PROBLEM.empty;
	const named = messages.locale;
	const name = typeof named === 'object' && typeof named.name === 'string' ? named.name.trim() : '';
	return { meta: { id, label: name || id, dir: dirFor(id) }, messages, dropped };
}
