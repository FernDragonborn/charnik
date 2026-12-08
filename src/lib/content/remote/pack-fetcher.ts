/*
 * Which `RemoteFetcher` this build fetches packs with: the desktop's goes through Rust, so its
 * webview keeps its `connect-src`; the web's is the browser's `fetch`, held to the same rule.
 */
import { detectPlatform, Platform } from '#lib/storage/platform.ts';
import { browserFetcher } from './browser-fetch';
import { tauriFetcher } from './tauri-fetch';
import type { RemoteFetcher } from './types';

export const packFetcher = (): RemoteFetcher =>
	detectPlatform() === Platform.Desktop ? tauriFetcher : browserFetcher;
