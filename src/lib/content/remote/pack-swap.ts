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
 * Is a pack folder being written right now — swapped in, renamed, rolled back or deleted?
 *
 * Each of those makes the folder briefly absent, and the listing of `content/` is the only record
 * of what is installed (docs/internals/content.md ▸ No manifests). The watcher keeps reloading
 * meanwhile, so whatever draws conclusions from that listing must stand back while this is true.
 * Two readers do:
 *
 * - `recoverInterruptedApply` takes `<pack>.new` beside a live folder for a dead run's litter and
 *   deletes it. During a run it is the tree about to be swapped in, and an apply's own writes are
 *   enough to fire the watcher.
 *
 * - `forgetUninstalledPacks` takes a missing folder for a deleted pack and drops its registry
 *   entry, the repo URL and the pin with it. A bundled pack registers itself again; a third-party
 *   one cannot.
 *
 * A counter rather than a boolean, because two pack writes can overlap.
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
 * Finish or undo an apply that was interrupted (crash, kill, power loss). Called at startup and on
 * every content rebuild, never while a write is in flight. The staging folders say where it
 * stopped:
 *
 * - live + `.new`: the swap never started; the half-built tree is junk.
 *
 * - `.prev` + `.new`: it died between the two renames; the pack is intact under `.prev`.
 *
 * - `.new` only: a first install died before there was a live folder; promote it.
 *
 * - live + `.prev`: nothing is wrong; `.prev` is the one-generation undo.
 *
 * - `.prev` only: the pack was deleted some other way, by hand in a file manager. Both writers
 *   build the replacement first and rename it in last, so an interrupted run always leaves `.new`
 *   as well. Renaming `.prev` back would bring back a pack the user deleted, plugin code included,
 *   so it is dropped.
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
