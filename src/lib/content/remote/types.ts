/*
 * The remote-fetch seam. Everything above it — the check/diff/apply logic and the GitHub adapter —
 * talks to this interface and never knows that the real implementation is an HTTP client in Rust.
 * Same shape as the `Storage` seam, and for the same two reasons: the webview must not be given
 * network reach (docs/internals/security.md), and the logic has to be testable without one.
 */

/** A conditional GET result. `notModified` is the case worth designing for: a `304` from an `ETag`
 *  costs no GitHub rate-limit quota, so a steady state where nothing changed is free forever. */
export type FetchResult =
	| { kind: 'ok'; body: string; etag?: string }
	| { kind: 'notModified' }
	| { kind: 'error'; status?: number; message: string };

export interface RemoteFetcher {
	/** Conditional GET of a text resource (the repo tree listing). `etag` replays as `If-None-Match`. */
	getText(url: string, etag?: string): Promise<FetchResult>;
	/** GET one file's exact bytes — content files are stored byte-for-byte (BOM/EOL matter). */
	getBytes(
		url: string,
	): Promise<{ kind: 'ok'; bytes: Uint8Array } | { kind: 'error'; message: string }>;
}

/** Bytes above this are refused rather than buffered — a content CSV is measured in hundreds of KB,
 *  and an unbounded read of a remote body is a memory-blowup waiting to happen (security.md). The
 *  desktop client enforces the same number where the body is read, in Rust (`MAX_BYTES`,
 *  `src-tauri/src/remote.rs`); this one is what a fetcher written in JS holds itself to. */
export const MAX_REMOTE_BYTES = 8 * 1024 * 1024;

/**
 * The same question asked of a whole PACK. `MAX_REMOTE_BYTES` bounds one response, so fifty
 * thousand small files pass it one by one, and `download` mode fetches without asking. So this cap
 * is read off the tree listing, which states every path and size before the first file is asked
 * for.
 *
 * The shipped SRD pack is some fifteen files and 2 MB, which leaves plenty of room for a large
 * compendium with illustrations or plugins. It guards against a runaway repo and says nothing
 * about how big content may be: raise it if a legitimate pack ever hits it.
 */
export const MAX_PACK_FILES = 200;
export const MAX_PACK_BYTES = 50 * 1024 * 1024;

/**
 * …and the same question asked of the REPO, which the per-pack caps cannot answer: they are applied
 * pack by pack, so a repo of a thousand small folders passes every one of them and still asks the
 * app to walk a thousand packs, diff each against the disk and list them all in the install panel.
 *
 * The shipped content repo publishes two. Fifty is "a compendium collection with room to grow",
 * well past anything a person browses through, and it is read off the same tree listing as the
 * others — before the first byte is fetched.
 */
export const MAX_REPO_PACKS = 50;

/**
 * What ONE automatic check may pre-download IN TOTAL, across packs and repos. The caps above are
 * per pack and per repo, so a check that walks several repos could clear every one of them and
 * still fetch gigabytes nobody asked for.
 *
 * Running out is not an error: the update is still found, offered and applied, and fetches its
 * bytes at that point instead of in advance.
 */
export const MAX_PREFETCH_BYTES = 100 * 1024 * 1024;

/** What is left of {@link MAX_PREFETCH_BYTES} for this check. A mutable object rather than a return
 *  value because it is spent by a loop inside a loop — packs within repos — and every level has to
 *  see the same remainder. */
export interface PrefetchBudget {
	left: number;
}

/**
 * A failure the UI can show. Two kinds on purpose: `i18n` is copy WE author (translatable, values
 * interpolated by the component), `raw` is what the network stack handed us — a machine string we
 * must not pretend to have written. Keeping them apart is what stops new untranslated English
 * leaking into the UI.
 */
export type UpdateError =
	// numbers stay numbers: a plural rule can't work on "3"
	| { kind: 'i18n'; key: string; values: Record<string, string | number> }
	| { kind: 'raw'; message: string };
