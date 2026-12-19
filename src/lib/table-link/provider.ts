/*
 * The one place a `TableLink` is chosen, as `storage/provider.ts` chooses a `Storage`: the desktop
 * app asks Rust, everything else has no table. Nothing above this names an implementation.
 */
import { Platform, detectPlatform } from '#lib/storage/platform.ts';
import { noopTableLink } from './noop';
import { tauriTableLink } from './tauri';
import type { TableLink } from './types';

// `web.ts` is the web demo's player seat, built and driven (`/dev/web-seat`); it is chosen here
// once the page draws its own join prompt and the web build ships the seat's wasm (TABLE-LINK-WEB)
export const getTableLink = (): TableLink =>
	detectPlatform() === Platform.Desktop ? tauriTableLink : noopTableLink;
