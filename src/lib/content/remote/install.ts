/*
 * Applying an update (REL-4 slice 3) — the only part of this feature that writes.
 *
 * **Always a user action** (security.md §7): nothing here runs on a timer. Checking and even
 * downloading can be automatic; changing someone's rules mid-campaign cannot.
 *
 * **Pack-level all-or-nothing, on the network AND on disk.** Every byte is fetched first, so a
 * failed download aborts with nothing written. Then the whole pack is rebuilt beside the live folder
 * and swapped in with a rename: per-file writes are atomic individually, but a 12-file update that
 * dies on file 7 leaves a root that is half old and half new, unresolvable by inspection. The
 * visible state goes from all-old to all-new, and the folder it replaced is kept one generation as
 * `<pack>.prev` — the only undo an applied update has.
 *
 * **The disk is re-checked immediately before the swap** against what the diff saw
 * (`FileChange.expectLocal`). A diff is shown and then waits for a click — minutes, or a restart —
 * and acting on a stale reading means silently overwriting an edit made in between.
 *
 * The content watcher needs no suppression here: its callback only re-READS (debounced), so a bulk
 * write coalesces into one reload — which is the correct reaction to content having changed.
 */
import { recordRowChanges, rowChangesInFile, ROW_CHANGE_BY, type RowChange } from '../row-history';
import type { Storage } from '#lib/storage/types.ts';
import type { ContentGraph } from '../loader';
import type { GithubRepo } from './github';
import type { RemoteFetcher, UpdateError } from './types';
import { gitBlobSha } from '../hash';
import type { CarryReport } from '../locale-merge';
import {
	beginCarryRun,
	finishCarryRun,
	keepLocalTranslations,
	setAsideRemovedTranslations,
} from '../translation-carry';
import {
	FILE_CHANGE,
	localPathIn,
	rowsDroppedFromFile,
	isContentCsv,
	translatedRowsDropped,
	type PackDiff,
} from './diff';
import { swapInNewTree } from './pack-swap';
import { type StagedFile, gatherBytes } from './pack-staging';
import { sourceClash, sourceClaimedElsewhere } from './pack-claims';

export interface ApplyResult {
	/** repo-relative paths written */
	written: string[];
	/** hand-edited files the update deliberately skipped */
	preserved: string[];
	/** present locally, gone upstream — deleted only when `removeDeleted` is asked for */
	removed: string[];
	/** set when NOTHING was written: the disk is exactly as it was */
	error?: UpdateError;
	/** `type:source:id` keys this update would drop from INSIDE a changed file. Set when the apply
	 *  stopped to ask about them; the same list is what `acceptRowRemovals` then approves. */
	rowRemovals?: string[];
	/** …and the ones among them that carry a translation, which goes with the row. Set with
	 *  `rowRemovals`. */
	translatedRowRemovals?: string[];
	/** The pack publishes rows under a `#content-source` ANOTHER pack already claims. Set when the
	 *  apply stopped to ask; `acceptSourceClaim` is what then approves it. */
	sourceClaim?: { source: string; owner: string };
	/** Files the disk moved under since the diff was computed. Set when the apply refused over them:
	 *  the diff it was handed is stale, and the caller owes the user a fresh one. */
	movedLocally?: string[];
	/** Files whose translations were merged into the incoming bytes rather than replaced by them
	 *  (`locale-merge.ts`), by dataDir-relative path. Absent when no file had any. */
	translations?: Record<string, CarryReport>;
}

export interface ApplyRequest {
	storage: Storage;
	fetcher: RemoteFetcher;
	/** where to fetch the files from */
	repo: GithubRepo;
	/** what to do — computed by `diffPack`, and shown to the user before this is called */
	diff: PackDiff;
	/** Delete files the remote no longer has. Off by default: a removal can orphan a character's
	 *  reference, so it stays an explicit choice made after seeing the impact preview. */
	removeDeleted?: boolean;
	/** The loaded content graph, so the apply can name the ROWS this update drops. Without it the
	 *  check is skipped (a fresh install has no graph to lose anything from). */
	graph?: ContentGraph | null;
	/** The user has now seen the row-level losses and said yes. */
	acceptRowRemovals?: boolean;
	/** …and the same for a `#content-source` another pack already publishes under. */
	acceptSourceClaim?: boolean;
}

/**
 * Fetch everything this diff wants, then write it. Returns what happened; on any download failure
 * it returns early with `error` and the disk untouched.
 */
export async function applyPackUpdate({
	storage,
	fetcher,
	repo,
	diff,
	removeDeleted = false,
	graph = null,
	acceptRowRemovals = false,
	acceptSourceClaim = false,
}: ApplyRequest): Promise<ApplyResult> {
	const wanted = diff.changes.filter(
		(c) => c.kind === FILE_CHANGE.added || c.kind === FILE_CHANGE.changed,
	);
	const preserved = diff.changes.filter((c) => c.kind === FILE_CHANGE.preserved).map((c) => c.path);
	const removable = diff.changes.filter((c) => c.kind === FILE_CHANGE.removed).map((c) => c.path);
	const nothing = { written: [], preserved, removed: [] };

	// phase 1 — get it all in hand; one failure means we write nothing at all
	const gathered = await gatherBytes({ storage, fetcher, repo, wanted });
	if ('error' in gathered) return { ...nothing, error: gathered.error };
	const staged = gathered.files;

	// phase 1½ — REFUSE a re-tagged pack. This is the only place it can be checked: the diff
	// compares blob SHAs without downloading, so the remote's `#content-source` is unknown until
	// now — and now is still before anything is written.
	const clash = await sourceClash(storage, diff.pack, staged);
	if (clash) return { ...nothing, error: clash };

	// phase 1⅝ — and does it claim a source that belongs to somebody ELSE? Same moment, same bytes,
	// opposite question: the check above catches a pack CHANGING its identity, this one catches a pack
	// WEARING another's. Asked rather than refused, because the legitimate case is real (a fork of the
	// SRD repo carries the SRD's tag by definition) — but it must be said out loud, since the tag is
	// what the compendium prints as the row's provenance.
	const claim = sourceClaimedElsewhere(graph, diff.pack, staged);
	if (claim && !acceptSourceClaim)
		return {
			...nothing,
			sourceClaim: claim,
			error: {
				kind: 'i18n',
				key: 'settings.packs.sourceClaimed',
				values: { pack: diff.pack, source: claim.source, owner: claim.owner },
			},
		};

	// phase 1¾ — the disk must still be what the diff was computed against. The user approved a
	// specific change to specific files; if any of them moved since (an edit in another window, a
	// pack folder replaced by hand), the approval no longer describes reality.
	const moved = await localChangesSince(storage, diff, removeDeleted);
	if (moved.length > 0)
		return {
			...nothing,
			movedLocally: moved,
			error: {
				kind: 'i18n',
				key: 'settings.packs.localChanged',
				values: { files: moved.join(', ') },
			},
		};

	// phase 1⅞ — what would DISAPPEAR from inside the files being rewritten. The file-level preview
	// shown before this point can only see whole files the remote dropped, which upstream rarely
	// does; deleting or re-iding a row inside a CSV is the ordinary case, and it arrives looking
	// exactly like any other changed file. The bytes are only here, so this is the first moment the
	// question can be answered at all — and it is still before anything is written.
	const rowRemovals = graph ? rowsDroppedByUpdate(graph, diff.pack, staged) : [];
	if (graph && rowRemovals.length > 0 && !acceptRowRemovals)
		return {
			...nothing,
			rowRemovals,
			translatedRowRemovals: await translatedRowsDropped(storage, graph, diff.pack, staged),
			error: {
				kind: 'i18n',
				key: 'settings.packs.rowsWouldVanish',
				values: { count: rowRemovals.length },
			},
		};

	// phase 2 — commit through a full replacement folder. Per-file writes are atomic on their own,
	// but a 12-file update that dies on file 7 leaves a root that is half old and half new and
	// unresolvable by inspection. Building the whole tree beside the live one and swapping it in with
	// a rename makes the visible state jump from all-old to all-new.
	const removed = removeDeleted ? removable : [];
	// LAST before the write, past every refusal above: a translation in a file being replaced is
	// merged into the incoming bytes, and the file it replaces is copied aside — neither of which a
	// refused apply has any business doing. A file being DELETED has nothing to merge into, so it is
	// only copied.
	const run = beginCarryRun(storage);
	const merged: StagedFile[] = [];
	for (const file of staged)
		merged.push({
			path: file.path,
			bytes: await keepLocalTranslations(run, localPathIn(diff.pack, file.path), file.bytes),
		});
	const dropping = removed.map((path) => localPathIn(diff.pack, path));
	for (const path of dropping) await setAsideRemovedTranslations(run, path);
	const changedRows = graph ? await rowChangesOfUpdate(storage, graph, diff.pack, merged) : [];
	await swapInNewTree(storage, diff.pack, merged, new Set(dropping));
	await finishCarryRun(run);
	// best-effort: the update is already on disk, and a history that failed to write is a shorter
	// history, not a reason to report the update itself as failed
	await recordRowChanges(storage, changedRows).catch(() => undefined);

	// the pre-download did its job; the cache is pruned as a whole after a check, so nothing is
	// deleted here — two packs can legitimately share a blob (the cache is content-addressed)
	return {
		written: staged.map((f) => f.path),
		preserved,
		removed,
		...(Object.keys(run.files).length > 0 ? { translations: run.files } : {}),
	};
}

/** Each row the update rewrites, keyed as the graph knows it, with the cells that change — read from
 *  the file on disk before the swap replaces it. */
async function rowChangesOfUpdate(
	storage: Storage,
	graph: ContentGraph,
	localPack: string,
	files: StagedFile[],
): Promise<{ key: string; change: RowChange }[]> {
	const decoder = new TextDecoder();
	const at = new Date().toISOString();
	const out: { key: string; change: RowChange }[] = [];
	for (const file of files) {
		const path = localPathIn(localPack, file.path);
		if (!isContentCsv(path) || !(await storage.exists(path))) continue;
		const rows = graph.rows.filter((row) => `${row.root}/${row.file}` === path);
		const changes = rowChangesInFile(await storage.read(path), decoder.decode(file.bytes));
		for (const [id, cells] of changes)
			for (const row of rows.filter((r) => r.id === id))
				out.push({
					key: row.effectiveId,
					change: { at, by: ROW_CHANGE_BY.pack, pack: localPack, cells },
				});
	}
	return out;
}

/** Every row the incoming bytes drop, across every file being rewritten. Decoded as text because
 *  that is what a CSV is; a `plugin.json`/`main.js` in the same set simply yields nothing. */
function rowsDroppedByUpdate(
	graph: ContentGraph,
	localPack: string,
	staged: StagedFile[],
): string[] {
	const decoder = new TextDecoder();
	const dropped = staged.flatMap((file) =>
		rowsDroppedFromFile(graph, localPathIn(localPack, file.path), decoder.decode(file.bytes)),
	);
	return [...new Set(dropped)].sort();
}

/**
 * Which files the diff's decisions no longer match. The diff recorded what it saw on disk
 * (`expectLocal`); this re-reads and compares, immediately before the write. A file that was
 * `preserved` is deliberately NOT checked — we are not touching it either way.
 */
async function localChangesSince(
	storage: Storage,
	diff: PackDiff,
	removeDeleted: boolean,
): Promise<string[]> {
	const guarded = diff.changes.filter(
		(c) =>
			c.expectLocal !== undefined &&
			(c.kind === FILE_CHANGE.added ||
				c.kind === FILE_CHANGE.changed ||
				(removeDeleted && c.kind === FILE_CHANGE.removed)),
	);
	const moved: string[] = [];
	for (const change of guarded) {
		const path = localPathIn(diff.pack, change.path);
		const now = (await storage.exists(path))
			? await gitBlobSha(await storage.readBytes(path))
			: null;
		if (now !== change.expectLocal) moved.push(change.path);
	}
	return moved;
}
