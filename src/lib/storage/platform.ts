/*
 * Which runtime the app is executing in — a LEAF, so anything may ask without pulling the storage
 * it decides. `provider.ts` re-exports both names; `diag/logger.ts` needs them and is imported BY
 * the provider, which is the cycle this file exists to avoid.
 */

/**
 * The one runtime environment the app can be executing in. One enum rather than two booleans
 * (`browser` + `isTauri()`) that together say one fact, so every platform decision reads from one
 * typed source with one detection point.
 */
export enum Platform {
	/** Tauri desktop/mobile webview → real filesystem (TauriStorage) + seed content onto disk. */
	Desktop = 'desktop',
	/** Plain browser (the web build) → IndexedDB for user data + bundled content over fetch. */
	Web = 'web',
	/** No `window` at all (no browser) → build-time prerender + Node tests. Read-only, no user store. */
	Headless = 'headless',
}

/**
 * Detect the current runtime. No `window` means a headless (non-browser) context; otherwise the
 * Tauri runtime injects `__TAURI_INTERNALS__`, with its `invoke`, into the webview's `window`, so its
 * presence means desktop and its absence means a plain browser.
 */
export function detectPlatform(): Platform {
	if (typeof window === 'undefined') return Platform.Headless;
	// not just `in window`: an element with that `id` in rendered prose puts the name on `window` too
	// (DOM clobbering), and only Tauri's object carries an `invoke` function
	const internals: unknown = Reflect.get(window, '__TAURI_INTERNALS__');
	const invoke: unknown =
		typeof internals === 'object' && internals !== null ? Reflect.get(internals, 'invoke') : null;
	return typeof invoke === 'function' ? Platform.Desktop : Platform.Web;
}

/**
 * Is the operating system Android or iOS? The line Rust draws with `cfg(mobile)`, and it is about the
 * system, never the size or the kind of the device. There the system gives an app one data folder of
 * its own, with no picker, and a store brings its updates; Windows, macOS and Linux leave both to
 * the app.
 */
export const isMobileOs = (): boolean => /Android|iPhone|iPad/.test(navigator.userAgent);
