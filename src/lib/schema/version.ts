/*
 * The schemaVersion convention.
 *
 * Both CONTENT rows and CHARACTER files carry a `schemaVersion` so saves made by an old build can
 * be migrated forward by a newer one. Bump the relevant constant when a breaking shape change
 * lands, and register a migration step here.
 *
 * Migrations are pure data transforms (vN -> vN+1), chained until the data reaches the
 * current version. They never reach back into UI or Storage.
 */

// v2: eight sparse item columns fold into `tags`, and `base_item_id` replaces the prose
// parenthetical `item_type` used to name a base weapon in. See content/migrations.ts.
// v3 (CONDEFF): conditions and runtime effects are ONE type, so a state row carries `kind` and the
// `valence` open enum in place of `negative` — a boolean whose default was inverted between the two.
export const CONTENT_SCHEMA_VERSION = 3;
// Desktop content SEED version — bump whenever the shipped SRD CSVs change (data, ids, headers). On
// update, a desktop install whose on-disk seed version is older is RE-SEEDED (untouched shipped
// files overwritten, user-edited ones preserved). A NEW FILE is the case this counter exists for
// and the easiest one to forget: nothing about an existing file changed, so nothing looks stale,
// and an install left at the old number simply never receives it. What each step brought is in the
// content repo's git.
export const CONTENT_SEED_VERSION = 98;
// v2: content ids migrated kebab→snake, so saved character refs are rewritten forward.
// v3: the same snaking re-run — the v2-SEEDED demo character still carried kebab refs.
// v4: a character has a `uid`, and its inventory and class rows an id of their own — a class row
// saved while slot picks were keyed by its index takes those keys onto its id.
// v5: the Adventuring Gear Potion of Healing is the common variety of Potions of Healing, so a row
// carrying the first carries the second, answered.
export const CHARACTER_SCHEMA_VERSION = 5;

export interface Versioned {
	schemaVersion: number;
}

/** A single forward step. Keyed by the version it upgrades FROM. */
export type Migration<T = unknown> = (data: T) => T;

/**
 * Run registered migrations until `data.schemaVersion` reaches `target`.
 * Throws if the data is newer than this build can handle, or a step is missing.
 */
export function migrate<T extends Versioned>(
	data: T,
	migrations: Record<number, Migration<T>>,
	target: number,
): T {
	if (typeof data.schemaVersion !== 'number') {
		throw new Error('missing schemaVersion');
	}
	if (data.schemaVersion > target) {
		throw new Error(
			`data schemaVersion ${data.schemaVersion} is newer than supported ${target}; update the app`,
		);
	}
	let cur = data;
	while (cur.schemaVersion < target) {
		const step = migrations[cur.schemaVersion];
		if (!step) throw new Error(`no migration from schemaVersion ${cur.schemaVersion}`);
		const next = step(cur);
		if (next.schemaVersion <= cur.schemaVersion) {
			throw new Error(`migration from ${cur.schemaVersion} did not advance schemaVersion`);
		}
		cur = next;
	}
	return cur;
}
