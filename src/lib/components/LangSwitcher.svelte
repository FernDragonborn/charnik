<script lang="ts">
	// The one canonical language switcher — reused everywhere (topbar, dialogs) so it looks and behaves
	// identically. Cycles the active locale through every installed language (`dropped-locales.svelte.ts`); the layout's reactive effect
	// pushes `app.activeLocale` into svelte-i18n, so the whole UI (including any open dialog) re-renders.
	import { provenance } from '#lib/actions/provenance.ts';
	import { _, FALLBACK_LOCALE } from '#lib/i18n/index.ts';
	import { installedLocales } from '#lib/i18n/dropped-locales.svelte.ts';
	import { app } from '#lib/stores/app.svelte.ts';

	/** The language by the start of its own name — "Укр", "Eng" — and not its code: "UK" reads as
	 *  the United Kingdom. */
	const shortName = $derived(
		(
			installedLocales.find((locale) => locale.id === app.activeLocale)?.label ?? app.activeLocale
		).slice(0, 3),
	);

	function cycle() {
		const ids = installedLocales.map((l) => l.id);
		app.activeLocale = ids[(ids.indexOf(app.activeLocale) + 1) % ids.length] ?? FALLBACK_LOCALE;
	}
</script>

<!-- `.chip` is the shared global chip style (styles/components.css) -->
<button
	type="button"
	class="chip"
	onclick={cycle}
	use:provenance={$_('settings.language')}
	aria-label={$_('settings.language')}
>
	<span lang={app.activeLocale}>{shortName}</span>
</button>
