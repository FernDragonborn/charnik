// The first paint's theme and text size, before the app mounts: the kind the saved mode shows (`stores/app.svelte.ts`,
// `styles/theme-choice.ts`). A picked custom theme of that kind replaces the built-in once it loads.
try {
	var saved = JSON.parse(localStorage.getItem('charnik:app') || 'null') || {};
	var mode =
		saved.themeMode || (saved.theme === 'light' ? 'light' : saved.theme ? 'dark' : 'system');
	var dark =
		mode === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : mode !== 'light';
	document.documentElement.dataset.theme = dark ? 'dark' : 'light';
	// the text size the layout sets (`util/text-size.ts`), so the type does not grow after the paint
	if (typeof saved.textSize === 'string')
		document.documentElement.dataset.textSize = saved.textSize;
} catch (unreadable) {
	// best effort: with no saved choice the stylesheet's own dark base stands until the layout mounts
}
