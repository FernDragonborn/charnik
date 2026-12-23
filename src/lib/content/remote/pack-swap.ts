/*
 * The two renames that put a pack's new tree in place, and what is read at startup to finish or undo
 * them when the app stopped in between.
 */
import type { Storage } from '#lib/storage/types.ts';
import { listFilesRecursive } from '#lib/storage/walk.ts';
import { localPath, localPathIn, withinPack } from './diff';
import type { StagedFile } from './pack-staging';

/** Where a replacement tree is built, and where the one it replaces is kept. Both live beside the
 *  pack, inside `content/`, and are excluded from pack discovery by name (`isReservedPackName`) —
 *  a content load that caught one of them would load every row twice. */
export const stagingDir = (pack: string): string => localPath(`${pack}.new`);
export const previousDir = (pack: string): string => localPath(`${pack}.prev`);
/** Where the undo copy waits while a swap makes a new one, so a swap that fails gives it back. */
const olderDir = (pack: string): string => localPath(`${pack}.old`);

/**
 * Build `<pack>.new` as a COMPLETE tree — every file the pack currently has, minus the ones being
 * removed, plus the ones being written — then swap it in with two renames.
 *
 * The old folder is kept as `<pack>.prev` rather than deleted: it is the only undo an applied update
 * has (a pin prevents, it does not revert), and it also catches the one edit the compare-and-set
 * above cannot — one made during the swap itself. It is replaced by the next apply, so at most one
 * generation is ever on disk.
 *
 * Crash safety comes from `recoverInterruptedApply`, which reads the leftovers at startup: the
 * three possible in-between states are each distinguishable by which folders exist.
 */
export async function swapInNewTree(
	storage: Storage,
	pack: string,
	staged: StagedFile[],
	dropping: Set<string>,
): Promise<void> {
	if (staged.length === 0 && dropping.size === 0) return; // nothing to do — don't churn a .prev
	// …so a content rebuild triggered by these very writes can't sweep the staging folder
	await duringPackWrite(async () => {
		try {
			await buildAndSwap(storage, pack, staged, dropping);
		} catch (e) {
			// A THROW mid-swap (a full disk, `EBUSY` from a CSV open in Excel, a name the OS refuses)
			// can land between the two renames, where the pack folder does not exist. Settling it here
			// — while the in-flight flag is still up — is the difference between "the update failed"
			// and losing the registry entry: once the flag drops, the next content rebuild reads the
			// missing folder as an uninstall and `forgetUninstalledPacks` takes the repo URL and the
			// pin with it. Recovery restores the files at the next launch; nothing restores those.
			await recoverInterruptedApply(storage, pack);
			throw e;
		}
	});
}

async function buildAndSwap(
	storage: Storage,
	pack: string,
	staged: StagedFile[],
	dropping: Set<string>,
): Promise<void> {
	const live = localPath(pack);
	const next = stagingDir(pack);
	await storage.remove(next).catch(() => {}); // a leftover from an interrupted attempt
	await storage.mkdir(next); // the replacement can legitimately be EMPTY (every file removed)

	// carry over everything not being written or dropped — including files the pack format doesn't
	// cover (a README, the user's notes) and hand-edited ones the update preserves
	const written = new Set(staged.map((f) => localPathIn(pack, f.path)));
	for (const path of await listFilesRecursive(storage, live)) {
		if (written.has(path) || dropping.has(path)) continue;
		await storage.writeBytes(
			`${next}/${path.slice(live.length + 1)}`,
			await storage.readBytes(path),
		);
	}
	// writeBytes preserves the exact bytes (a content CSV's BOM/CRLF are load-bearing for Excel + the hash)
	for (const file of staged)
		await storage.writeBytes(`${next}/${withinPack(file.path)}`, file.bytes);

	const prev = previousDir(pack);
	const older = olderDir(pack);
	await storage.remove(older).catch(() => {});
	if (await storage.exists(prev)) await storage.rename(prev, older);
	if (await storage.exists(live)) await storage.rename(live, prev);
	await storage.rename(next, live);
	await storage.remove(older).catch(() => {});
}

/**
 * Is a pack folder being written RIGHT NOW — swapped in, renamed, rolled back or deleted? Anything
 * that DRAWS CONCLUSIONS FROM THE `content/` LISTING must stand back while one is.
 *
 * The listing is the only record of what is installed (there is no manifest, docs/internals/content.md ▸ No manifests),
 * and every one of these operations makes a pack folder briefly absent — between the two renames of
 * a swap, between `rename` and `renamePackEntry`, for the length of a rollback. The watcher reloads
 * throughout. Two readers act on that listing and both do damage with it:
 *
 *  - `recoverInterruptedApply` reads `<pack>.new` beside a live folder as "the swap never started,
 *    this tree is junk" and deletes it — true between runs, fatal during one. Reachable in
 *    production, not theoretical: an apply's own writes fire the watcher (28 events for a
 *    three-file pack), whose debounced reload rebuilds the graph, which is where recovery runs.
 *  - `forgetUninstalledPacks` reads a missing folder as "the user deleted this pack" and drops its
 *    registry entry — the repo URL and the pin with it. A bundled pack re-adopts itself; a
 *    third-party one has nothing left to say where it came from.
 *
 * So the flag is raised by every pack WRITE, not only by apply, and it is a counter rather than a
 * boolean because two of them can legitimately overlap.
 */
let packWrites = 0;
export const isPackWriteInFlight = (): boolean => packWrites > 0;

/** Run something that moves or deletes a pack folder, with the flag raised for its whole duration. */
export async function duringPackWrite<T>(run: () => Promise<T>): Promise<T> {
	packWrites += 1;
	try {
		return await run();
	} finally {
		packWrites -= 1;
	}
}

/**
 * Finish or undo an apply that was interrupted (crash, kill, power loss) — call at startup and on
 * every content rebuild, never while one is in flight. The staging folders say where it stopped:
 *
 *  - live + `.new`      → the swap never started; the half-built tree is junk.
 *  - `.prev` + `.new`   → it died between the two renames; the pack is intact under `.prev`.
 *  - `.new` only        → it died before there was ever a live folder (a first install); promote it.
 *  - `.prev` only       → NOT an interruption. See below.
 *
 * `.prev` alongside a live folder is NOT a leftover either — that is the deliberate one-generation
 * undo.
 *
 * **Why a lone `.prev` cannot be an interrupted run.** Both writers build the replacement tree
 * FIRST and rename it in LAST (`buildAndSwap`: `.prev`→`.old` → live→`.prev` → `.new`→live;
 * `rollbackPack`: live→`.new` → `.prev`→live), so at the only moment the pack is missing, BOTH
 * staging folders exist. A `.prev` on its own therefore means the live folder left by some other
 * route — deleted in a file manager, or by an older build's uninstall, which did not clean up
 * after itself. Renaming it back would "restore" a pack the user had deleted (plugin code
 * included, one launch later), so it is dropped instead: an undo copy for a pack that is gone has
 * nothing left to undo.
 */
export async function recoverInterruptedApply(storage: Storage, pack: string): Promise<void> {
	await recoverSwap(storage, pack);
	await settleOlderCopy(storage, pack);
}

async function recoverSwap(storage: Storage, pack: string): Promise<void> {
	const live = localPath(pack);
	const next = stagingDir(pack);
	const prev = previousDir(pack);
	if (await storage.exists(live)) {
		if (await storage.exists(next)) await storage.remove(next).catch(() => {});
		return;
	}
	const halfSwapped = await storage.exists(next);
	if (await storage.exists(prev)) {
		if (!halfSwapped) return void (await storage.remove(prev).catch(() => {}));
		await storage.rename(prev, live);
		await storage.remove(next).catch(() => {});
		return;
	}
	if (halfSwapped) await storage.rename(next, live);
}

/** A swap that stopped before it finished leaves the undo copy it set aside under `.old`: it goes
 *  back to being `.prev` when nothing took that place, and is dropped when something did or when
 *  the pack itself is gone. */
async function settleOlderCopy(storage: Storage, pack: string): Promise<void> {
	const older = olderDir(pack);
	if (!(await storage.exists(older))) return;
	if ((await storage.exists(localPath(pack))) && !(await storage.exists(previousDir(pack))))
		await storage.rename(older, previousDir(pack));
	else await storage.remove(older).catch(() => {});
}

/** Delete a pack's staging folders. An UNINSTALL must take them with it: `<pack>.prev` is dead
 *  weight the moment the pack is gone, and a later install of the same name would inherit it as its
 *  "undo", putting a stranger's files back under a rollback. */
export async function removeStaging(storage: Storage, pack: string): Promise<void> {
	await storage.remove(stagingDir(pack)).catch(() => {});
	await storage.remove(previousDir(pack)).catch(() => {});
	await storage.remove(olderDir(pack)).catch(() => {});
}
