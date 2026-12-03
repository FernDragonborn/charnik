/*
 * Source & collision configuration — the user's browse-layer filtering of loaded content, persisted
 * across sessions as a FILE in the data root via the Storage seam (ARCH-2 / B6). On desktop & mobile
 * (Tauri) that's a real `collisions.json` in dataDir — portable with the data folder and surviving a
 * webview cache wipe; on the web build the same seam backs it with IndexedDB (no filesystem there).
 * The invariant names `collisions.json`; it carries the source/file toggles too (one browse-config,
 * no reason to split). This does NOT touch the loader/core graph: the full graph always loads, and
 * `isRowActive` filters what the compendium / search / creation pickers SHOW. So toggling a source or
 * resolving a collision is live (a reactive `$state`), needs no reload, and never drops data.
 *
 * Two-dimensional source filtering (PLAN invariant): a row is shown iff its FILE is enabled AND its
 * SOURCE tag is enabled. Plus collision resolution: when the same `type:id` exists in several sources
 * that overlap an edition, the user can keep just one source (keep-one) or show them all (keep-all).
 */
import { HOMEBREW_SOURCE } from './homebrew';
import { rowName, type ContentGraph, type LoadedRow } from './loader';
import { readStored } from '#lib/util/persist.ts';
import { getUserStorage } from '#lib/storage/provider.ts';
import { announceConfigWrite, onConfigWrittenElsewhere } from '#lib/storage/tab-sync.ts';

/** The browse-config file in the data root (Tauri fs on desktop/mobile; IndexedDB on web). */
const CONFIG_PATH = 'collisions.json';
/** The pre-ARCH-2 localStorage key; read once to migrate an existing config into the file. */
const LEGACY_KEY = 'charnik:sources';

/** A collision group's resolution: `KEEP_ALL` = keep every source (default), else the one source tag
 *  to keep. Spelled as a plain `string` with a named constant beside it, because `'all' | string`
 *  collapses to `string` anyway — the union LOOKED like it constrained something and didn't. */
export const KEEP_ALL = 'all';
export type CollisionChoice = string;

interface SourceConfigData {
	/** disabled content FILES, as `root/file` paths. */
	disabledFiles: string[];
	/** disabled SOURCE tags (e.g. "SRD 5.1"). */
	disabledSources: string[];
	/** `type:id` article key → which source wins (or 'all'). */
	collisions: Record<string, CollisionChoice>;
}

const emptyConfig = (): SourceConfigData => ({
	disabledFiles: [],
	disabledSources: [],
	collisions: {},
});

/** Parse a stored JSON blob into a config, merged over empty defaults (a missing/corrupt snapshot →
 *  all-active). Pure — exported so the merge is unit-testable without touching Storage. */
export function parseSourceConfig(raw: string | null): SourceConfigData {
	if (!raw) return emptyConfig();
	try {
		return { ...emptyConfig(), ...(JSON.parse(raw) as Partial<SourceConfigData>) };
	} catch {
		return emptyConfig();
	}
}

/** Reactive, persisted config. Starts empty (all-active) and is populated by `initSourceConfig` at
 *  app start; mutate via the helpers below (each persists to the file). Kept as flat arrays/records
 *  so it serializes straight to JSON. */
export const sourceConfig = $state<SourceConfigData>(emptyConfig());

/** Copy a parsed config INTO the shared reactive singleton (in place, so existing readers stay bound). */
function adoptConfig(cfg: SourceConfigData): void {
	sourceConfig.disabledFiles = cfg.disabledFiles;
	sourceConfig.disabledSources = cfg.disabledSources;
	sourceConfig.collisions = cfg.collisions;
}

let stopFollowingOtherTabs: (() => void) | undefined;

/** Load the persisted browse-config from the data root (once, at app start). If the file is absent
 *  but an old localStorage blob exists, migrate it into the file. Never throws — a read failure just
 *  leaves the all-active defaults. */
export async function initSourceConfig(): Promise<void> {
	stopFollowingOtherTabs ??= onConfigWrittenElsewhere(CONFIG_PATH, () => void initSourceConfig());
	const storage = getUserStorage();
	let raw: string | null = null;
	try {
		raw = await storage.read(CONFIG_PATH);
	} catch {
		/* no file yet */
	}
	if (raw === null) {
		// one-time migration from the pre-ARCH-2 localStorage blob (desktop users keep their config)
		const legacy = readStored<Partial<SourceConfigData>>(LEGACY_KEY);
		if (legacy) {
			adoptConfig({ ...emptyConfig(), ...legacy });
			persist();
			return;
		}
	}
	adoptConfig(parseSourceConfig(raw));
}

// Persist writes the WHOLE blob; chain them so two quick toggles can't land out of order, and
// stringify at execution time so the last write always reflects the latest state.
let writeChain: Promise<void> = Promise.resolve();
function persist(): void {
	writeChain = writeChain
		.catch(() => {})
		.then(() => getUserStorage().write(CONFIG_PATH, JSON.stringify(sourceConfig)))
		.then(() => announceConfigWrite(CONFIG_PATH))
		// a persist failure (quota, or no backing store in tests/SSR) must not crash the session or
		// surface as an unhandled rejection — the session continues, the change just isn't saved.
		.catch(() => {});
}

function toggleIn(list: string[], value: string): void {
	const i = list.indexOf(value);
	if (i >= 0) list.splice(i, 1);
	else list.push(value);
}

/** Toggle a content file (path `root/file`) on/off. */
export function toggleFile(path: string): void {
	toggleIn(sourceConfig.disabledFiles, path);
	persist();
}
/**
 * A pack moved to another folder, so every one of its files has a new path — and the per-file
 * toggles are stored BY PATH. Without this a rename silently switches back on every file the user
 * had switched off, which is the fourth thing keyed by the folder name (`renamePack` already moves
 * the registry entry, the `.prev` undo copy and any pending offer).
 */
export function renameFileRoot(fromRoot: string, toRoot: string): void {
	const within = (path: string) => path === fromRoot || path.startsWith(`${fromRoot}/`);
	if (!sourceConfig.disabledFiles.some(within)) return;
	sourceConfig.disabledFiles = sourceConfig.disabledFiles.map((path) =>
		within(path) ? `${toRoot}${path.slice(fromRoot.length)}` : path,
	);
	persist();
}

/**
 * Switch a whole GROUP of files at once — the affordance behind "hide this pack".
 *
 * Deliberately built on the file dimension instead of a third stored dimension: a pack IS its
 * folder, so "every file under `content/<pack>/`" already names it exactly, `renameFileRoot` already
 * moves those paths when the folder moves, and there is nothing new to persist or migrate. One state
 * change and one write, rather than N of each through `toggleFile`.
 */
export function setFilesEnabled(paths: string[], enabled: boolean): void {
	const affected = new Set(paths);
	const kept = sourceConfig.disabledFiles.filter((p) => !affected.has(p));
	sourceConfig.disabledFiles = enabled ? kept : [...kept, ...paths];
	persist();
}

/** Toggle a source tag on/off. */
export function toggleSource(source: string): void {
	toggleIn(sourceConfig.disabledSources, source);
	persist();
}
/** Set a collision group's resolution (which source wins, or 'all'). */
export function setCollision(key: string, choice: CollisionChoice): void {
	// the edition-less key an older config holds would keep answering for the other edition
	delete sourceConfig.collisions[key.slice(0, key.lastIndexOf('@'))];
	if (choice === KEEP_ALL) delete sourceConfig.collisions[key];
	else sourceConfig.collisions[key] = choice;
	persist();
}

export const filePath = (row: Pick<LoadedRow, 'root' | 'file'>): string =>
	`${row.root}/${row.file}`;
/** What an article is, whichever source holds it. */
type ArticleIdentity = { type: string; id: string };
const articleKey = (row: ArticleIdentity): string => `${row.type}:${row.id}`;
/** A collision is resolved per EDITION: a 5e fork of a spell competes with the 5e row, never with the
 *  5.5e one, which is the same article in the other edition (audit-ui C2). */
const collisionKey = (row: ArticleIdentity, system: string): string =>
	`${articleKey(row)}@${system}`;

/** What a collision was resolved to in one edition. A key without an edition is what an older
 *  `collisions.json` holds; it still answers, until that collision is resolved again. */
export const collisionChoice = (
	row: ArticleIdentity,
	system: string,
	cfg: SourceConfigData = sourceConfig,
): CollisionChoice =>
	cfg.collisions[collisionKey(row, system)] ?? cfg.collisions[articleKey(row)] ?? KEEP_ALL;

/** Whether a row is currently shown: its file enabled AND its source enabled AND it isn't the losing
 *  side of a resolved collision in every edition it is in. Pure over the reactive config, so any list
 *  that filters through it re-derives when the user flips a toggle — no reload. */
export function isRowActive(row: LoadedRow, cfg: SourceConfigData = sourceConfig): boolean {
	if (cfg.disabledFiles.includes(filePath(row))) return false;
	if (cfg.disabledSources.includes(row.source)) return false;
	const lost = (system: string) => {
		const choice = collisionChoice(row, system, cfg);
		return choice !== KEEP_ALL && choice !== row.source;
	};
	return !row.systems.length || !row.systems.every(lost);
}

export interface CollisionGroup {
	key: string; // `${type}:${id}@${system}`
	type: string;
	id: string;
	system: string;
	name: string;
	sources: string[]; // distinct sources in the group
	rows: LoadedRow[];
}

/** Collision groups = the same `type:id` held by 2+ sources in ONE edition, so both would be "active"
 *  there — an ambiguity worth resolving. The normal 5e/5.5e SRD pair never forms one: each edition
 *  holds one row, and the article's edition toggle is what moves between them. */
/** A collision the user made on purpose: their own homebrew forking a row. It coexists by default
 *  (homebrew sorts on top) and is listed, but it is not a problem to count (audit-ui C2). */
export const isOwnFork = (group: CollisionGroup): boolean =>
	group.sources.includes(HOMEBREW_SOURCE) && group.sources.length === 2;

export function detectCollisions(graph: ContentGraph): CollisionGroup[] {
	const out: CollisionGroup[] = [];
	for (const rows of graph.articles.values()) {
		const systems = [...new Set(rows.flatMap((r) => r.systems))];
		for (const system of systems) {
			const here = rows.filter((r) => r.systems.includes(system));
			const sources = [...new Set(here.map((r) => r.source))];
			const first = here[0];
			if (sources.length < 2 || !first) continue;
			out.push({
				key: collisionKey(first, system),
				type: first.type,
				id: first.id,
				system,
				name: rowName(first),
				sources,
				rows: here,
			});
		}
	}
	return out.sort((a, b) => a.name.localeCompare(b.name) || a.system.localeCompare(b.system));
}
