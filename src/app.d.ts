// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	/** Shipped app version, injected by Vite's `define` from package.json (see vite.config.ts). */
	const __APP_VERSION__: string;
	const __SRD_ATTRIBUTION__: string;

	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		interface PageState {
			compendiumTrailDepth?: number;
			/** The article a followed link came from, named on the way back to it. */
			compendiumParentTitle?: string;
			/** How many drawers are open over the page, each a step Back closes (`back-closes.ts`). */
			drawers?: number;
		}
		// interface Platform {}
	}
}

export {};
