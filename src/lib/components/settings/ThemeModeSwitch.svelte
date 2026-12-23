<script lang="ts">
	// System, Light or Dark: which of the player's two picked themes is on screen. It stands
	// over the theme picker, whose two groups it chooses between.
	import type { IconName } from '../Icon.svelte';
	import SegmentedChoice from '../SegmentedChoice.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { THEME_MODES, type ThemeMode } from '#lib/styles/theme-choice.ts';

	const MODE_ICON: Record<ThemeMode, IconName> = {
		system: 'sun-moon',
		light: 'sun',
		dark: 'moon',
	};
</script>

<SegmentedChoice
	label={$_('settings.theme')}
	value={app.themeMode}
	choices={THEME_MODES.map((id) => ({
		id,
		label: $_(`settings.general.themeMode.${id}`),
		icon: MODE_ICON[id],
	}))}
	onpick={(id) => (app.themeMode = id)}
/>
