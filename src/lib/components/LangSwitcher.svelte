<script lang="ts">
	// The one canonical language switcher — reused everywhere (topbar, dialogs) so it looks and behaves
	// identically. Cycles the active locale through the discovered LOCALES; the layout's reactive effect
	// pushes `app.activeLocale` into svelte-i18n, so the whole UI (including any open dialog) re-renders.
	import { provenance } from '#lib/actions/provenance.ts';
	import { _, LOCALES, FALLBACK_LOCALE } from '#lib/i18n/index.ts';
	import { app } from '#lib/stores/app.svelte.ts';

	/** The language by the start of its own name — "Укр", "Eng" — and not its code: "UK" reads as
	 *  the United Kingdom (audit-ui C18). */
	const shortName = $derived(
		(LOCALES.find((locale) => locale.id === app.activeLocale)?.label ?? app.activeLocale).slice(
			0,
			3,
		),
	);

	function cycle() {
		const ids = LOCALES.map((l) => l.id);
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
