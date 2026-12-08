/*
 * The web build's `RemoteFetcher` — the browser's own `fetch`, held to what the desktop's client in
 * Rust holds itself to (`src-tauri/src/remote.rs` ▸ `is_pack_host`): `https` only, a repository's API
 * under `api.github.com/repos/` or a file on `raw.githubusercontent.com`, no credentials and no port
 * in the address, a redirect only to another such address, and a body of at most
 * `MAX_REMOTE_BYTES`. Both hosts answer any origin (`Access-Control-Allow-Origin: *`) and expose
 * `ETag`, so a listing replays it as the desktop's does.
 */
import { parseUrl } from '#lib/util/links.ts';
import { MAX_REMOTE_BYTES, type FetchResult, type RemoteFetcher } from './types';

const NOT_MODIFIED = 304;
const REQUEST_TIMEOUT_MS = 60_000;

/** May this address be fetched? The same rule as the desktop's, so a pack reachable on one is
 *  reachable on the other and nothing else is. */
export function isPackAddress(address: string): boolean {
	const url = parseUrl(address);
	if (!url || url.protocol !== 'https:' || url.username || url.password || url.port) return false;
	if (url.hostname === 'api.github.com') return url.pathname.startsWith('/repos/');
	return url.hostname === 'raw.githubusercontent.com';
}

/** Read a body, refusing it once it passes the ceiling rather than buffering whatever arrives. */
export async function readCapped(res: Response): Promise<Uint8Array> {
	const declared = Number(res.headers.get('content-length') ?? '0');
	if (declared > MAX_REMOTE_BYTES) throw new Error(`larger than ${MAX_REMOTE_BYTES} bytes`);
	if (!res.body) return new Uint8Array(await res.arrayBuffer());
	const chunks: Uint8Array[] = [];
	let size = 0;
	const reader = res.body.getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.length;
		if (size > MAX_REMOTE_BYTES) {
			await reader.cancel();
			throw new Error(`larger than ${MAX_REMOTE_BYTES} bytes`);
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(size);
	let at = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, at);
		at += chunk.length;
	}
	return bytes;
}

async function get(url: string, etag?: string): Promise<Response> {
	if (!isPackAddress(url)) throw new Error(`not an address Charnik fetches packs from: ${url}`);
	const res = await fetch(url, {
		credentials: 'omit',
		redirect: 'follow',
		signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		...(etag ? { headers: { 'If-None-Match': etag } } : {}),
	});
	// `fetch` follows redirects on its own; where it landed is held to the same rule
	if (!isPackAddress(res.url)) throw new Error(`redirected away from a pack address: ${res.url}`);
	return res;
}

const failure = (e: unknown) => ({
	kind: 'error' as const,
	message: e instanceof Error ? e.message : String(e),
});

export const browserFetcher: RemoteFetcher = {
	async getText(url: string, etag?: string): Promise<FetchResult> {
		try {
			const res = await get(url, etag);
			if (res.status === NOT_MODIFIED) return { kind: 'notModified' };
			if (!res.ok) return { kind: 'error', status: res.status, message: `HTTP ${res.status}` };
			const body = new TextDecoder().decode(await readCapped(res));
			const tag = res.headers.get('etag');
			return tag === null ? { kind: 'ok', body } : { kind: 'ok', body, etag: tag };
		} catch (e) {
			// offline is the common case and stays quiet, as on the desktop: a value, not a throw
			return failure(e);
		}
	},

	async getBytes(url: string) {
		try {
			const res = await get(url);
			if (!res.ok) return { kind: 'error' as const, message: `HTTP ${res.status}` };
			return { kind: 'ok' as const, bytes: await readCapped(res) };
		} catch (e) {
			return failure(e);
		}
	},
};
