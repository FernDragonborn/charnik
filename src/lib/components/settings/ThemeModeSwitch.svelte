<script lang="ts">
	// System, Light or Dark: which of the player's two picked themes is on screen. In General, where a
	// person looks for it first, and over the theme picker, whose two groups it chooses between.
	import Icon, { type IconName } from '../Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { THEME_MODES, type ThemeMode } from '#lib/styles/theme-choice.ts';

	const MODE_ICON: Record<ThemeMode, IconName> = {
		system: 'sun-moon',
		light: 'sun',
		dark: 'moon',
	};
</script>

{#each THEME_MODES as mode (mode)}
	<button
		class="pill-btn"
		class:accent={app.themeMode === mode}
		aria-pressed={app.themeMode === mode}
		onclick={() => (app.themeMode = mode)}
	>
		<Icon name={MODE_ICON[mode]} size={13} />
		{$_(`settings.general.themeMode.${mode}`)}
	</button>
{/each}
