/*
 * UI i18n (P1 convention; full i18n is roadmap P5).
 *
 * `svelte-i18n` was chosen so a user can DROP IN a new locale catalog and switch without
 * a rebuild. The language list is therefore DISCOVERED from this registry — never a
 * hardcoded array inside a component. It holds the built-in catalogs; a catalog the player drops in
 * joins them through `dropped-locales.svelte.ts`. Missing keys fall back to English.
 */
import { get } from 'svelte/store';
import { register, init, locale, waitLocale, json, _ } from 'svelte-i18n';

export type Dir = 'ltr' | 'rtl';

/**
 * The catalog lookup a pure formatter TAKES rather than reaches for.
 *
 * `$_`'s shape, so a component hands over its own and the module stays locale-free — and so the
 * lookup follows a locale switch, which a captured string does not. `default` is what makes a
 * content value safe to translate: a homebrew school with no key reads as its own name.
 */
export type Translate = (
	key: string,
	options?: { values?: Record<string, string | number>; default?: string },
) => string;

export interface LocaleMeta {
	/** BCP-47-ish id used as the catalog filename and `lang` attribute. */
	id: string;
	/** Endonym shown in the language switcher. */
	label: string;
	dir: Dir;
}

export const FALLBACK_LOCALE = 'en';

/** Base language codes that render right-to-left. Used to set <html dir>. */
const RTL_LANGS = new Set(['ar', 'he', 'fa', 'ur', 'dv', 'ps', 'yi']);

/** Bundled catalogs. Add an entry + a `locales/<id>.json` to ship another language. */
export const LOCALES: LocaleMeta[] = [
	{ id: 'en', label: 'English', dir: 'ltr' },
	{ id: 'uk', label: 'Українська', dir: 'ltr' },
];

// Vite resolves this template import against ./locales/*.json at build time.
for (const { id } of LOCALES) {
	register(id, () => import(`./locales/${id}.json`));
}

/** The language a first launch opens in: the first of the system's own that Charnik speaks. A region
 *  falls back to its language, so `uk-UA` opens Ukrainian. */
export function firstLocale(preferred: readonly string[]): string {
	for (const tag of preferred) {
		const wanted = tag.toLowerCase();
		const found = LOCALES.find(
			({ id }) => id.toLowerCase() === wanted || id.toLowerCase() === wanted.split('-')[0],
		);
		if (found) return found.id;
	}
	return FALLBACK_LOCALE;
}

/** Text direction for a locale id (independent of svelte-i18n, which doesn't track it). */
export function dirFor(localeId: string): Dir {
	const base = localeId.toLowerCase().split('-')[0] ?? '';
	return RTL_LANGS.has(base) ? 'rtl' : 'ltr';
}

/**
 * Initialize the catalogs. Call once (from the root layout load) and await the returned
 * promise via `waitLocale()` so the first paint has messages.
 */
export async function startI18n(initialLocale: string = FALLBACK_LOCALE): Promise<void> {
	// `init` returns `void | Promise<void>`; await normalizes it to a real Promise.
	await init({ fallbackLocale: FALLBACK_LOCALE, initialLocale });
	// every catalog, not just the active one: the roller matches what you TYPE against every language
	// installed, so a Ukrainian «перевага» finds its row under an English UI and back. Catalogs are a
	// few KB each and this is the only place that can know they are all in before anything reads them.
	await Promise.all(LOCALES.map(({ id }) => waitLocale(id)));
}

/**
 * Translate from outside a component.
 *
 * A view-model raising a toast has no `$_`, which is how a screenful of English sentences ended up
 * as literals in `combat/*` and `build/*`. This reads the live store, so it follows a locale switch
 * exactly like the markup does — the value is read at call time, never captured.
 *
 * With no locale set, `svelte-i18n` THROWS rather than returning anything. A notice must never be
 * the thing that breaks the action that raised it — a failed cast is a worse bug than an unformatted
 * one — so the key is handed back instead. The app sets a locale before its first paint; what
 * reaches this branch is a node test driving a view-model with no i18n at all.
 */
export const t = (key: string, values?: Record<string, string | number>): string =>
	get(locale) == null ? key : get(_)(key, values ? { values } : undefined);

/**
 * The live catalog as a `Translate`, for handing to a pure formatter from outside a component.
 *
 * Read it at CALL time, never at module scope: the returned function looks the locale up on every
 * call, so a view-model that captures one still follows a language switch.
 */
export const translator = (): Translate => (key, options) =>
	get(locale) == null ? (options?.default ?? key) : get(_)(key, options);

export { locale, waitLocale, json, _ };
