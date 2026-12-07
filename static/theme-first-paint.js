// The first paint's theme, before the app mounts: the kind the saved mode shows (`stores/app.svelte.ts`,
// `styles/theme-choice.ts`). A picked custom theme of that kind replaces the built-in once it loads.
try {
	var saved = JSON.parse(localStorage.getItem('charnik:app') || 'null') || {};
	var mode =
		saved.themeMode || (saved.theme === 'light' ? 'light' : saved.theme ? 'dark' : 'system');
	var dark =
		mode === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : mode !== 'light';
	document.documentElement.dataset.theme = dark ? 'dark' : 'light';
} catch (unreadable) {
	// best effort: with no saved choice the stylesheet's own dark base stands until the layout mounts
}
