/*
 * L3 plugin HOST — discovery + consent hashing (pure logic; the reactive store and registry wiring
 * live in plugin-store.svelte.ts). Normative contract: docs/internals/plugins.md §2 (packaging) + §6
 * (lifecycle/consent) and the PLG-SEC checklist in docs/internals/plugins.md.
 *
 * A plugin is a folder `<namespace>/` with `plugin.json` + `main.js`, read through the Storage seam
 * (own-your-data: a plugin is a folder you can read; tests use MemoryStorage). It lives EITHER in
 * `<dataDir>/plugins/` (placed by hand) or inside a content pack, `<dataDir>/content/<pack>/plugins/`
 * — code and the data it serves ship as ONE unit, so installing or removing a pack can't leave half
 * of it behind. Arriving via a pack grants nothing: consent is per-plugin and hash-pinned below.
 * Everything read here is UNTRUSTED input: the folder name is grammar-checked, the manifest is
 * strictly zod-validated (unknown keys rejected, length caps, https-only url), `main.js` is read
 * ONCE into the same buffer that gets consent-hashed AND evaluated (closes TOCTOU — PLG-SEC 12).
 *
 * Consent = `(namespace, sha256(len(main.js) ‖ main.js ‖ len(plugin.json) ‖ plugin.json))`, each file
 * LENGTH-PREFIXED (8-byte big-endian) so bytes can't migrate across the file boundary and collide
 * (§6.3). SHA-256, not the content-drift xxh64 — consent is an adversarial trust gate. The record
 * is stored OUTSIDE the dataDir so a merged/imported "campaign backup" can carry plugin CODE but
 * never its permission, and outside the WEBVIEW's reach so page script cannot write it either
 * (`PluginPrefsStore` below).
 */
import { z } from 'zod';
import type { Storage } from '../storage/types';

/** `main.js` size cap (docs/internals/plugins.md §2). */
const MAX_MAIN_JS_BYTES = 256 * 1024;
/** `plugin.json` sanity cap (a manifest is a few hundred bytes; anything huge is hostile). */
const MAX_MANIFEST_BYTES = 8 * 1024;
/** The namespace/folder grammar (docs/internals/plugins.md §1) — lowercase only, no `.`/`/`/`\`, so traversal is
 *  unrepresentable; ANY folder not matching is rejected (incl. Windows case-folded lookalikes:
 *  matching is exact, `My-Homebrew` never silently resolves to `my-homebrew`). */
const NAMESPACE_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;

/** Strict manifest schema (§2): unknown keys REJECTED, every field capped, url https-only. */
export const pluginManifestSchema = z.strictObject({
	api: z.literal(1),
	namespace: z.string().regex(NAMESPACE_RE),
	name: z.string().min(1).max(64),
	version: z
		.string()
		.max(32)
		.regex(/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/, 'not a semver version'),
	author: z.string().max(64).optional(),
	url: z
		.string()
		.max(256)
		.regex(/^https:\/\//, 'https:// only')
		.optional(),
	description: z.string().max(280).optional(),
});
/** What the plugin gives, said in a reader's language: `description_<locale>` beside `description`,
 *  as content takes `name_<code>` (§2). Read apart from the strict schema, which knows no locale. */
const LOCALIZED_DESCRIPTION = /^description_([a-z]{2,3}(?:-[a-z0-9]{2,8})*)$/i;
const DESCRIPTION_MAX = 280;
type PluginManifest = z.infer<typeof pluginManifestSchema> & {
	/** `description_<locale>` by locale; a manifest built by hand may carry none. */
	descriptions?: Record<string, string>;
};

/** The manifest's translated descriptions taken out of it, so the rest meets the strict schema. */
function splitDescriptions(parsed: unknown): {
	rest: unknown;
	descriptions: Record<string, string>;
	problem?: string;
} {
	if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
		return { rest: parsed, descriptions: {} };
	const rest: Record<string, unknown> = {};
	const descriptions: Record<string, string> = {};
	for (const [key, value] of Object.entries(parsed)) {
		const locale = LOCALIZED_DESCRIPTION.exec(key)?.[1];
		if (locale === undefined) rest[key] = value;
		else if (typeof value !== 'string' || value.length > DESCRIPTION_MAX)
			return {
				rest,
				descriptions,
				problem: `${key} — text of at most ${DESCRIPTION_MAX} characters`,
			};
		else descriptions[locale.toLowerCase()] = value;
	}
	return { rest, descriptions };
}

/** What a plugin gives, in the reader's locale where its author wrote one, else in the one they did. */
export function pluginDescription(manifest: PluginManifest | undefined, locale: string): string {
	return manifest?.descriptions?.[locale] ?? manifest?.description ?? '';
}

/** Where a plugin folder was found. A pack ships code and data as ONE unit, so `pack` is also the
 *  provenance the consent dialog shows — the user didn't place this folder themselves. */
export const LOCAL_ORIGIN = 'local';

/** One discovered plugin folder. `ok` plugins are loadable (pending consent); broken ones carry
 *  the reason — surfaced in Settings/content-health, never silently skipped. */
export interface DiscoveredPlugin {
	namespace: string;
	/** `LOCAL_ORIGIN` for a hand-placed folder, else the content pack that ships it. */
	origin: string;
	ok: boolean;
	manifest?: PluginManifest;
	/** The full `main.js` source — the ONE buffer that is hashed and later evaluated. */
	code?: string;
	/** The §6.3 consent hash (hex), present when `ok`. */
	hash?: string;
	/** Why the folder is not loadable (bad manifest, missing file, over cap…). */
	problem?: string;
}

const enc = new TextEncoder();

/** 8-byte big-endian byte-length prefix — makes the file boundary part of what's signed (§6.3). */
function lengthPrefixed(bytes: Uint8Array): Uint8Array[] {
	const len = new Uint8Array(8);
	new DataView(len.buffer).setBigUint64(0, BigInt(bytes.length));
	return [len, bytes];
}

/** `sha256(len(mainJs) ‖ mainJs ‖ len(manifestRaw) ‖ manifestRaw)` as lowercase hex. */
export async function consentHash(mainJs: string, manifestRaw: string): Promise<string> {
	const parts = [...lengthPrefixed(enc.encode(mainJs)), ...lengthPrefixed(enc.encode(manifestRaw))];
	const buf = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let off = 0;
	for (const p of parts) {
		buf.set(p, off);
		off += p.length;
	}
	const digest = await crypto.subtle.digest('SHA-256', buf);
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The legacy plugins root, directly inside the dataDir: where a hand-placed plugin has always
 *  gone, and still may. Kept because it shipped (CHANGELOG 0.4) — installs must not break. */
const PLUGINS_DIR = 'plugins';
/** Content packs live here, and a pack carries its plugins in its own `plugins/` subfolder. */
const CONTENT_DIR = 'content';

/** Every folder that may hold plugin folders, in PRECEDENCE order (see `discoverPlugins`). */
async function pluginRoots(storage: Storage): Promise<{ dir: string; origin: string }[]> {
	// a pack is a folder; its code lives in a fixed `plugins/` subfolder so "does this pack contain
	// code?" is one listing, both for the user and for the installer that offers it. Sorted because
	// precedence on a duplicate namespace must not depend on filesystem enumeration order.
	const packs = (await storage.list(CONTENT_DIR).catch(() => []))
		.filter((e) => e.isDir)
		.map((e) => ({ dir: `${e.path}/plugins`, origin: e.name }))
		.sort((a, b) => a.origin.localeCompare(b.origin));
	return [{ dir: PLUGINS_DIR, origin: LOCAL_ORIGIN }, ...packs];
}

/**
 * Discover every plugin folder — hand-placed under `<dataDir>/plugins/`, plus the ones content
 * packs ship in `<dataDir>/content/<pack>/plugins/`. Never throws: a missing root yields nothing;
 * a broken folder yields an entry with `problem` (shown to the user, never silent).
 *
 * **A namespace is globally unique**, because it is the identity a `plugin:<namespace>:<handler>`
 * token refers to (§1) — a token cannot name a pack, so two providers of one namespace would leave
 * the dispatch ambiguous. A second claimant is therefore REPORTED, not silently shadowed: the
 * hand-placed folder wins (it is unambiguously the user's own), packs are ordered by name, and
 * every loser becomes a visible `problem` row rather than a plugin that mysteriously isn't running.
 */
export async function discoverPlugins(storage: Storage): Promise<DiscoveredPlugin[]> {
	const out: DiscoveredPlugin[] = [];
	const claimed = new Map<string, string>(); // namespace → the origin that got it
	for (const { dir, origin } of await pluginRoots(storage)) {
		if (!(await storage.exists(dir))) continue;
		for (const entry of await storage.list(dir)) {
			if (!entry.isDir) continue;
			const namespace = entry.name;
			if (!NAMESPACE_RE.test(namespace)) {
				out.push({
					namespace,
					origin,
					ok: false,
					problem: 'folder name is not a valid plugin namespace',
				});
				continue;
			}
			const taken = claimed.get(namespace);
			if (taken !== undefined) {
				out.push({
					namespace,
					origin,
					ok: false,
					problem: `namespace "${namespace}" is already provided by ${taken} — rename one, they cannot both answer the same plugin token`,
				});
				continue;
			}
			claimed.set(
				namespace,
				origin === LOCAL_ORIGIN ? 'your own plugins folder' : `pack "${origin}"`,
			);
			out.push(await readPlugin(storage, `${dir}/${namespace}`, namespace, origin));
		}
	}
	return out;
}

async function readPlugin(
	storage: Storage,
	dir: string,
	namespace: string,
	origin: string,
): Promise<DiscoveredPlugin> {
	let manifestRaw: string;
	let code: string;
	try {
		manifestRaw = await storage.read(`${dir}/plugin.json`);
		code = await storage.read(`${dir}/main.js`);
	} catch {
		return {
			namespace,
			origin,
			ok: false,
			problem: 'plugin.json or main.js is missing/unreadable',
		};
	}
	if (enc.encode(code).length > MAX_MAIN_JS_BYTES)
		return { namespace, origin, ok: false, problem: 'main.js exceeds the 256 KB cap' };
	if (enc.encode(manifestRaw).length > MAX_MANIFEST_BYTES)
		return { namespace, origin, ok: false, problem: 'plugin.json is implausibly large' };

	let parsed: unknown;
	try {
		parsed = JSON.parse(manifestRaw);
	} catch {
		return { namespace, origin, ok: false, problem: 'plugin.json is not valid JSON' };
	}
	const split = splitDescriptions(parsed);
	if (split.problem)
		return { namespace, origin, ok: false, problem: `plugin.json invalid: ${split.problem}` };
	const m = pluginManifestSchema.safeParse(split.rest);
	if (!m.success) {
		const first = m.error.issues[0];
		return {
			namespace,
			origin,
			ok: false,
			problem: `plugin.json invalid: ${first ? `${first.path.join('.')} — ${first.message}` : 'shape'}`,
		};
	}
	if (m.data.api !== 1)
		return { namespace, origin, ok: false, problem: 'requires a newer Charnik (api > 1)' };
	if (m.data.namespace !== namespace)
		return {
			namespace,
			origin,
			ok: false,
			problem: `manifest namespace "${m.data.namespace}" ≠ folder name "${namespace}"`,
		};

	return {
		namespace,
		origin,
		ok: true,
		manifest: { ...m.data, descriptions: split.descriptions },
		code,
		hash: await consentHash(code, manifestRaw),
	};
}

// --- Consent + enable records (app-side storage, OUTSIDE the dataDir — PLG-SEC 12) --------------

export interface PluginPrefs {
	/** namespace → the §6.3 hash the user consented to. Hash mismatch ⇒ consent void until re-granted. */
	consent: Record<string, string>;
	/** namespace → user-enabled flag (independent of consent validity). */
	enabled: Record<string, boolean>;
	/** The global "disable all plugins" kill switch (§6.4). */
	killSwitch: boolean;
}

export const emptyPrefs = (): PluginPrefs => ({ consent: {}, enabled: {}, killSwitch: false });

/**
 * Where the record lives. Every call answers the record AS IT THEN STANDS, because the page does
 * not hold it: on desktop it is Rust's, in a directory the webview has no capability over
 * (`plugin-prefs-tauri.ts`), so nothing here can be written by script that got into the page.
 */
export interface PluginPrefsStore {
	read(): Promise<PluginPrefs>;
	/** Ask the user — in a native dialog, in `locale` — whether `namespace` may run the code that
	 *  hashes to `hash`. Recorded and switched on only on a yes; a no answers the record unchanged. */
	grant(namespace: string, hash: string, locale: string): Promise<PluginPrefs>;
	/** Take consent and enablement away. Never asks: less permission needs nobody's leave. */
	forget(namespaces: string[]): Promise<PluginPrefs>;
	/** Switch one on or off. On holds only where a consent already stands, and asks that consent
	 *  again in a native dialog worded in `locale`; off never asks. */
	setEnabled(namespace: string, enabled: boolean, locale: string): Promise<PluginPrefs>;
	/** Arm or lift the "disable all plugins" switch. Lifting it asks in a native dialog. */
	setKillSwitch(on: boolean, locale: string): Promise<PluginPrefs>;
}

/** Is this discovered plugin runnable under the given prefs? (consented to EXACTLY these bytes,
 *  user-enabled, kill switch off). A hash mismatch is also the "disabled — code changed" state. */
export function isRunnable(p: DiscoveredPlugin, prefs: PluginPrefs): boolean {
	return (
		p.ok &&
		!prefs.killSwitch &&
		prefs.enabled[p.namespace] === true &&
		p.hash !== undefined &&
		prefs.consent[p.namespace] === p.hash
	);
}
