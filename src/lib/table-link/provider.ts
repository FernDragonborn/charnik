/*
 * The one place a `TableLink` is chosen, as `storage/provider.ts` chooses a `Storage`: the desktop
 * app asks Rust, a browser sits through the web seat's worker (a player only, and only where the
 * build ships the seat's wasm — `available()` asks), and a page with no browser has no table.
 * Nothing above this names an implementation.
 */
import { Platform, detectPlatform } from '#lib/storage/platform.ts';
import { noopTableLink } from './noop';
import { tauriTableLink } from './tauri';
import { webTableLink } from './web';
import type { TableLink } from './types';

export const getTableLink = (): TableLink => {
	const platform = detectPlatform();
	if (platform === Platform.Desktop) return tauriTableLink;
	return platform === Platform.Web ? webTableLink : noopTableLink;
};
