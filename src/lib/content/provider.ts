/*
 * The app-wide content graph, loaded once and cached.
 *
 * DESKTOP and WEB: on first run we SEED the bundled SRD CSVs into the user's own storage (a
 * `<dataDir>/content/…` folder on desktop, IndexedDB on the web) and from then on load the graph from
 * there, beside characters and homebrew. On desktop this is what makes "own your data as CSV" real —
 * the content lives in a folder you can open, not just inside the app bundle; on both it is what
 * lets a translation or an edit of a shipped row be saved, since the bundled copy is read-only. A `CONTENT_SEED_VERSION` marker makes an app UPDATE re-seed the shipped
 * files when their data changed (else a returning user would be stuck on the old SRD): untouched
 * files are overwritten, hand-edited ones (hash drift) are preserved; homebrew/characters untouched.
 * A pack the user UNINSTALLED is never re-seeded — the bundled SRD is a pack like any other, so
 * deleting it sticks, and re-installing it is the same paste-a-URL flow as any pack. HEADLESS
 * (prerender, tests) reads the bundled CSVs over fetch and writes nothing.
 *
 * The set of roots is NOT a constant: each folder under `content/` is one content PACK (the shipped
 * SRD is simply the pack we bundle), discovered by scanning — see `discoverContentRoots`.
 *
 * Everything above this uses `getContentGraph()` and never touches Storage directly.
 */
import { BASE_PATH } from '#lib/config/base-path.ts';
import { FetchStorage } from '#lib/storage/fetch.ts';
import { getUserStorage, detectPlatform, Platform } from '#lib/storage/provider.ts';
import type { Storage } from '#lib/storage/types.ts';
import { listFilesRecursive } from '#lib/storage/walk.ts';
import { loadContent, type ContentGraph, type ContentSource } from './loader';
import { HOMEBREW_ROOT } from './homebrew';
import { CONTENT_DIR, discoverContentRoots, isProtectedFromOverwrite, packNameOf } from './disk';
import { parseContentDirectives } from './meta';
import { CONTENT_SEED_VERSION } from '#lib/schema/version.ts';

import { duringPackWrite, isPackWriteInFlight, recoverInterruptedApply } from './remote/pack-swap';

import {
	bundledPacks,
	forgetPack,
	missingBundled,
	orphanedTranslations,
	packConfig,
	registerPack,
	SHIPPED_PACK_REPO,
	unDismissMissing,
} from './packs.svelte';
import { logger } from '#lib/diag/logger.ts';
import { errText } from '#lib/util/format.ts';
import {
	beginCarryRun,
	finishCarryRun,
	keepLocalTranslations,
	orphanedIn,
	type CarryRun,
} from './translation-carry';

/** Records which CONTENT_SEED_VERSION was last written to the data dir. Lives beside the seeded roots
 *  but OUTSIDE them (the loader only scans the `srd-*` roots), so it's never parsed as content. */
const SEED_VERSION_FILE = 'content/.seed-version';

let cache: Promise<ContentGraph> | null = null;

/** Load (once) and return the merged content graph (SRD ∪ user homebrew). */
export function getContentGraph(): Promise<ContentGraph> {
	return (cache ??= buildGraph());
}

async function buildGraph(): Promise<ContentGraph> {
	const platform = detectPlatform();

	// homebrew lives in the writable user store (desktop FS / web IndexedDB); absent when headless
	const homebrew: ContentSource[] =
		platform === Platform.Headless ? [] : [{ storage: getUserStorage(), root: HOMEBREW_ROOT }];

	const bundled = new FetchStorage(BASE_PATH);
	if (platform !== Platform.Headless) {
		// seed/UPDATE the BUNDLED packs into the user's storage (first run + version bumps), then read
		// every pack that is actually installed there — the bundled set plus anything the user added.
		const user = getUserStorage();
		// an apply that was killed mid-swap left staging folders behind; settle them before anything
		// looks at `content/`, or a half-swapped pack is what gets loaded
		const shipped = await discoverContentRoots(bundled);
		await recoverInterruptedApplies(user, shipped.map(packNameOf));
		await seedShippedContent(bundled, user, shipped, CONTENT_SEED_VERSION);
		const installed = await discoverContentRoots(user);
		// Mid-write (apply / rename / rollback / uninstall) a pack folder is briefly absent, and
		// "absent" is what both statements below read. `forgetUninstalledPacks` guards itself — it is
		// the destructive one; the same flag here keeps a swap from flashing "your rules are gone".
		forgetUninstalledPacks(installed);
		adoptShippedPacks(shipped.filter((root) => installed.includes(root)));
		// deleting a bundled pack is allowed and sticks — but it is the rules the app runs on, so the
		// absence is REPORTED (layout prompt + a restore button in Settings), never silently endured
		bundledPacks.packs = shipped.map(packNameOf);
		if (!isPackWriteInFlight())
			missingBundled.packs = shipped.filter((root) => !installed.includes(root)).map(packNameOf);
		return loadContent(user, installed, homebrew);
	}
	// headless (build-time prerender / tests): read the bundled CSVs over fetch
	return loadContent(bundled, await discoverContentRoots(bundled), homebrew);
}

/**
 * The shipped SRD is A PACK, not a special case (REL-4 slice 4) — it just happens to be the one we
 * bundle, so it has a floor no download can take away. Registering it against the repo it is
 * released from (`SHIPPED_PACK_REPO`) is what lets it be updated on the SAME path as any
 * third-party pack: rules data ships without an app build, which is the entire point of REL-4.
 *
 * Give every bundled pack a registry entry, unless the user already has one (theirs wins — they may
 * have re-pointed it at a fork). Never overwrites a pin. Called with the packs that are actually ON
 * DISK: one the user uninstalled must not reappear in the list as an install offer.
 */
function adoptShippedPacks(shipped: string[]): void {
	for (const root of shipped)
		if (packConfig.packs[packNameOf(root)] === undefined)
			registerPack(packNameOf(root), SHIPPED_PACK_REPO);
}

/**
 * Settle any pack left mid-apply (crash, kill, power loss). The staging folders are their own
 * evidence — `<pack>.new` / `<pack>.prev` next to `content/` — so this needs no journal to read:
 * find the base names, and let `recoverInterruptedApply` decide per pack which state it is in.
 * `.prev` beside a live folder is not an interruption; it is the kept undo copy, and stays.
 */
export async function recoverInterruptedApplies(
	storage: Storage,
	shipped: string[],
): Promise<void> {
	// An apply in flight owns those folders; they are evidence of a DEAD run only between runs. This
	// is reached on every content rebuild, including the one the watcher fires from an apply's own
	// writes — so without this guard a long apply sweeps its own staging tree (`isPackWriteInFlight`).
	if (isPackWriteInFlight()) return;
	const entries = await storage.list(CONTENT_DIR).catch(() => []);
	const interrupted = new Set(
		entries
			.filter((e) => e.isDir && /\.(new|prev|old)$/i.test(e.name))
			.map((e) => e.name.replace(/\.(new|prev|old)$/i, '')),
	);

	// only a pack this app installed or ships: a `notes.prev` folder the user made is theirs
	const ours = (pack: string) => packConfig.packs[pack] !== undefined || shipped.includes(pack);
	for (const pack of interrupted) if (ours(pack)) await recoverInterruptedApply(storage, pack);
}

/**
 * The registry describes what is INSTALLED, and a folder can leave without asking it: deleting the
 * pack in a file manager is a supported way to do anything here. An entry with no folder behind it
 * would list a pack that isn't there, offer to check it for updates, and — for a bundled one — show
 * it twice, once as installed and once as deleted-but-restorable.
 *
 * Forgetting is safe because it is self-healing: a bundled pack re-registers itself the moment its
 * files are back (`adoptShippedPacks`, right below), and a third-party one is re-registered by the
 * install that brings it back — WHICH IS WHY the in-flight guard is here rather than at the caller.
 * A pack being applied, renamed, rolled back or uninstalled has no folder for a moment
 * (`isPackWriteInFlight`), and a listing taken then says "uninstalled" about a pack that is merely
 * between two renames. Self-healing does not reach it: only a BUNDLED pack re-adopts itself, so a
 * third-party pack loses its repo URL and its pin with nothing left that knows where they came from.
 */
export function forgetUninstalledPacks(installed: string[]): void {
	if (isPackWriteInFlight()) return;
	const onDisk = new Set(installed.map(packNameOf));
	for (const pack of Object.keys(packConfig.packs)) if (!onDisk.has(pack)) forgetPack(pack);
}

/**
 * Put a bundled pack back, from the copy inside the app — the undo for a deletion, offered both at
 * launch (when the rules are simply gone) and in Settings. It re-copies rather than downloading, so
 * it works with no network: the bundle is the floor a fresh install starts from, and this is the
 * same copy step, asked for explicitly instead of happening behind the user's back.
 */
export async function restoreBundledPacks(packs: string[]): Promise<void> {
	const bundled = new FetchStorage(BASE_PATH);
	const user = getUserStorage();
	// Under the in-flight flag, like every other writer of `content/`: this brings a pack back file by
	// file, and a watcher-driven rebuild landing in the middle would build a graph from half of it —
	// while `forgetUninstalledPacks` reads the same still-changing listing to decide what was removed.
	const run = beginCarryRun(user);
	await duringPackWrite(async () => {
		for (const pack of packs) {
			const root = `${CONTENT_DIR}/${pack}`;
			for (const path of await listFilesRecursive(bundled, root)) {
				// …and under the rule the seed obeys: a file whose body no longer matches its own
				// `#content-hash` is the user's, and no writer of ours overwrites it. Restore is offered
				// for a pack that is ABSENT, so this normally finds nothing — but "normally" is not a
				// guard, and a folder half-deleted by hand is exactly when it stops being true.
				if ((await user.exists(path)) && (await isProtectedFromOverwrite(user, path))) continue;

				await user.writeBytes(
					path,
					await keepLocalTranslations(run, path, await bundled.readBytes(path)),
				);
			}
		}
	});
	await finishCarryRun(run);
	noteOrphanedTranslations(run);
	unDismissMissing(packs);
	resetContentGraph();
}

/** A pack update names these rows before the click; the seed and the restore have no click to stop
 *  at, so what they could not carry is left for the layout to say. */
function noteOrphanedTranslations(run: CarryRun): void {
	const count = orphanedIn(run);
	if (count === 0) return;
	orphanedTranslations.count += count;
	orphanedTranslations.backupDir = run.backupDir;
}

/** What the seed's version marker says when it holds no version: never written (a first run), or
 *  written and now unreadable — which is NOT a first run, since a first run seeds every bundled pack
 *  again, the ones the user deleted included. */
const SEED_MARKER = { absent: 'absent', unreadable: 'unreadable' } as const;
type SeedMarker = (typeof SEED_MARKER)[keyof typeof SEED_MARKER];

/** The CONTENT_SEED_VERSION last written to disk, or why there is none. */
async function readSeedVersion(store: Storage): Promise<number | SeedMarker> {
	try {
		if (!(await store.exists(SEED_VERSION_FILE))) return SEED_MARKER.absent;
		const n = Number((await store.read(SEED_VERSION_FILE)).trim());
		return Number.isFinite(n) ? n : SEED_MARKER.unreadable;
	} catch {
		return SEED_MARKER.unreadable;
	}
}

/**
 * Seed / UPDATE the shipped SRD roots on disk (desktop). On a fresh install (no version marker) OR
 * when the app ships a newer `shippedVersion` than what's on disk, every shipped file is (re)written
 * — EXCEPT one the user has hand-edited (hash drift → preserved). Homebrew + characters are never
 * touched (different roots). When already at `shippedVersion`, only genuinely-missing roots are
 * filled (belt-and-suspenders). Idempotent. Returns the paths it preserved (surfaced to the user).
 * Pure over the Storage seam — unit-testable with two MemoryStorages.
 */
export async function seedShippedContent(
	from: Storage,
	to: Storage,
	roots: string[],
	shippedVersion: number,
): Promise<{ preserved: string[]; failed: string[]; replaced: string[] }> {
	const onDisk = await readSeedVersion(to);
	if (onDisk === shippedVersion) return { preserved: [], failed: [], replaced: [] };
	const firstRun = onDisk === SEED_MARKER.absent;
	logger.info('content: seeding shipped packs', {
		roots: roots.length,
		from: onDisk,
		to: shippedVersion,
		firstRun,
	});

	const preserved: string[] = [];
	/** Plugin files a user edited in place, replaced all the same (`disk.ts` ▸ the plugins/ rule):
	 *  said, since nothing else would. */
	const replaced: string[] = [];
	/** Files another program held open (Excel locks the CSV it shows): left as they are, and the
	 *  seed runs again at the next launch, rather than one lock failing the whole load. */
	const failed: string[] = [];
	const run = beginCarryRun(to);
	for (const root of roots) {
		// A pack the user UNINSTALLED stays uninstalled. A fresh data dir gets every bundled pack;
		// after that the bundle only ever REFRESHES packs that are still there, so a bundled pack is
		// exactly as deletable as any other and an app update can't quietly put it back.
		if (!firstRun && !(await to.exists(root))) continue;
		// a shipped file the user renamed is the same file: it is found by its `#content-id` and
		// refreshed where it is, never seeded again beside itself as a second copy of every row
		const renamed = firstRun ? new Map<string, string>() : await pathsByContentId(to, root);
		// RECURSIVE, because a pack may carry plugins in `plugins/<ns>/` (PLUGINS §2) and a one-level
		// listing dropped their code silently — while the pack DIFFER walked the same folder in full,
		// so the two halves of "what is in this pack" disagreed about a bundled one.
		for (const shipped of await listFilesRecursive(from, root)) {
			const bytes = await from.readBytes(shipped);
			const path = (await to.exists(shipped))
				? shipped
				: (renamed.get(contentIdOf(bytes)) ?? shipped);

			const exists = await to.exists(path);
			if (exists && (await isProtectedFromOverwrite(to, path))) {
				preserved.push(path); // user hand-edited this shipped file → keep their version
				continue;
			}
			if (exists && path.includes('/plugins/') && !(await sameBytes(to, path, bytes)))
				replaced.push(path);
			// writeBytes creates parent dirs + preserves exact bytes (BOM/CRLF intact). A file holding
			// translations is merged rather than replaced: an app update is the one writer here with no
			// preview and no undo, so it is the last place a translation may be lost to.
			try {
				await to.writeBytes(path, await keepLocalTranslations(run, path, bytes));
			} catch (e) {
				failed.push(path);
				logger.warn('content: a shipped file could not be refreshed', { path, error: errText(e) });
			}
		}
	}
	await finishCarryRun(run);
	noteOrphanedTranslations(run);
	if (failed.length === 0) await to.write(SEED_VERSION_FILE, String(shippedVersion));
	logger.info('content: seed complete', { preserved, failed });
	if (replaced.length)
		logger.warn('content: plugin files edited in place were replaced by the shipped ones', {
			replaced,
		});
	return { preserved, failed, replaced };
}

/** Does the file at `path` hold exactly these bytes? An unreadable one does not. */
async function sameBytes(store: Storage, path: string, bytes: Uint8Array): Promise<boolean> {
	const held = await store.readBytes(path).catch(() => null);
	return held !== null && held.length === bytes.length && held.every((b, i) => b === bytes[i]);
}

/** A CSV's own `#content-id`, or '' when it carries none. */
function contentIdOf(bytes: Uint8Array): string {
	return parseContentDirectives(new TextDecoder().decode(bytes)).directives.get('id') ?? '';
}

/** Every CSV already in a pack folder, by its `#content-id`. A file that cannot be read is left out:
 *  it is not a file the seed could write to anyway. */
async function pathsByContentId(store: Storage, root: string): Promise<Map<string, string>> {
	const byId = new Map<string, string>();
	for (const path of await listFilesRecursive(store, root)) {
		if (!path.toLowerCase().endsWith('.csv')) continue;
		const id = await store
			.readBytes(path)
			.then(contentIdOf)
			.catch(() => '');
		if (id) byId.set(id, path);
	}
	return byId;
}

/** Drop the cache (e.g. after the user adds/edits homebrew and wants a reload). */
export function resetContentGraph(): void {
	cache = null;
}
