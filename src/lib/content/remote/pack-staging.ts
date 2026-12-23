/*
 * Getting an update's bytes, verified against the SHA the diff named: from the cache a pre-download
 * filled, or off the network. Nothing here writes into `content/`.
 */
import type { Storage } from '#lib/storage/types.ts';
import { rawUrl, type GithubRepo } from './github';
import type { PrefetchBudget, RemoteFetcher, UpdateError } from './types';
import { gitBlobSha } from '../hash';
import { FILE_CHANGE, type FileChange, type PackDiff } from './diff';

/**
 * Where pre-downloaded bytes wait between "check and pre-download" and the click that applies them.
 *
 * **Content-addressed: the file NAME is the git blob SHA.** That is what makes a cache on disk safe
 * rather than a second source of truth to keep in sync — there is no invalidation rule to get wrong
 * (different bytes ⇒ different name), two packs shipping the same file cost one entry, and a
 * truncated or tampered entry is caught by re-hashing it instead of trusted because it exists.
 *
 * It lives OUTSIDE `content/`, because every folder in there is a pack by definition
 * (`discoverContentRoots`) and a cache is not content.
 */
const CACHE_DIR = '.pack-cache';
export const cachePath = (sha: string): string => `${CACHE_DIR}/${sha}`;

/** One file in hand, not yet on disk. */
export interface StagedFile {
	path: string;
	bytes: Uint8Array;
}

interface GatherRequest {
	storage: Storage;
	fetcher: RemoteFetcher;
	repo: GithubRepo;
	wanted: FileChange[];
}

/**
 * Get every wanted file's bytes: from the staging cache when a pre-download already fetched them,
 * off the network otherwise. Nothing is written to `content/` here — this is the "all or nothing"
 * half, so a failure anywhere returns an error with the disk untouched.
 *
 * **Every byte is verified against the blob SHA we diffed against**, cached or fresh. It costs one
 * hash of data we are already holding, and it closes the one failure mode that would otherwise be
 * invisible: `raw.githubusercontent.com` serving a stale or newer copy than the tree listing said,
 * which would write content whose SHA still doesn't match — an update that reappears every check and
 * can never be cleared.
 */
export async function gatherBytes({
	storage,
	fetcher,
	repo,
	wanted,
}: GatherRequest): Promise<{ files: StagedFile[] } | { error: UpdateError }> {
	const files: StagedFile[] = [];
	for (const change of wanted) {
		const cached = change.sha === undefined ? null : await readCached(storage, change.sha);
		if (cached) {
			files.push({ path: change.path, bytes: cached });
			continue;
		}
		const res = await fetcher.getBytes(rawUrl(repo, change.path));
		if (res.kind === 'error')
			return { error: { kind: 'raw', message: `${change.path}: ${res.message}` } };
		if (change.sha !== undefined && (await gitBlobSha(res.bytes)) !== change.sha)
			return {
				error: { kind: 'i18n', key: 'settings.packs.contentMoved', values: { path: change.path } },
			};
		files.push({ path: change.path, bytes: res.bytes });
	}
	return { files };
}

/** A cache entry, only if it is really the bytes its name claims — a truncated write or a tampered
 *  file is treated as a miss and re-fetched, never trusted for existing. */
async function readCached(storage: Storage, sha: string): Promise<Uint8Array | null> {
	try {
		const bytes = await storage.readBytes(cachePath(sha));
		return (await gitBlobSha(bytes)) === sha ? bytes : null;
	} catch {
		return null;
	}
}

/**
 * Pre-download an update's bytes into the cache, so applying it later is instant and works offline
 * (the `download` update mode). Writes nothing into `content/`: downloading is not applying, and
 * applying stays a click (security.md §7). Failures are silent — a pre-fetch nobody asked to watch
 * must not produce an error the user can't act on, and apply will simply fetch then.
 */
export async function stagePackUpdate({
	storage,
	fetcher,
	repo,
	diff,
	budget,
}: {
	storage: Storage;
	fetcher: RemoteFetcher;
	repo: GithubRepo;
	diff: PackDiff;
	/** What the whole check may still pre-download. Absent = unmetered (a caller doing one pack on
	 *  purpose). Spending it here rather than estimating up front keeps the accounting honest for a
	 *  listing that states no file sizes. */
	budget?: PrefetchBudget;
}): Promise<boolean> {
	let complete = true;
	for (const change of diff.changes) {
		if (change.kind !== FILE_CHANGE.added && change.kind !== FILE_CHANGE.changed) continue;
		if (change.sha === undefined) continue;
		if ((await readCached(storage, change.sha)) !== null) continue;
		// out of budget: stop FETCHING, don't stop offering. The update is still found and still
		// applies — it just pays for its bytes at the click instead of ahead of it.
		if (budget !== undefined && budget.left <= 0) {
			complete = false;
			continue;
		}
		const res = await fetcher.getBytes(rawUrl(repo, change.path));
		if (res.kind === 'error' || (await gitBlobSha(res.bytes)) !== change.sha) {
			complete = false;
			continue;
		}
		await storage.writeBytes(cachePath(change.sha), res.bytes);
		if (budget !== undefined) budget.left -= res.bytes.byteLength;
	}
	return complete;
}

/** Is this whole update already downloaded? Drives the "ready to apply offline" hint. */
export async function isStaged(storage: Storage, diff: PackDiff): Promise<boolean> {
	const wanted = diff.changes.filter(
		(c) => c.kind === FILE_CHANGE.added || c.kind === FILE_CHANGE.changed,
	);
	if (wanted.length === 0) return false;
	for (const change of wanted) {
		if (change.sha === undefined) return false;
		if ((await readCached(storage, change.sha)) === null) return false;
	}
	return true;
}

/**
 * Throw away staged bytes nothing is waiting for. Called once a check has finished, when the set of
 * pending updates is complete and therefore authoritative: an upstream that changes twice before the
 * user applies anything would otherwise leave the first download on disk forever.
 */
export async function pruneCache(storage: Storage, keep: Set<string>): Promise<void> {
	for (const entry of await storage.list(CACHE_DIR).catch(() => []))
		if (!entry.isDir && !keep.has(entry.name)) await storage.remove(entry.path).catch(() => {});
}
