export const PLAY_VIEWPORTS = [
	{ width: 1280, touch: false, play: 'main .hero' },
	{ width: 768, touch: false, play: 'main .column-play .pane:nth-child(3)' },
	{ width: 512, touch: false, play: 'main .column-play .pane:nth-last-child(1):nth-child(2)' },
	{ width: 393, touch: true, play: 'main .phone-play' },
	{ width: 320, touch: true, play: 'main .phone-play' },
];

export function viewportOptions({ width, touch }, height) {
	// the baselines are the dark theme, and a fresh app follows the system's colour scheme
	return {
		viewport: { width, height },
		isMobile: touch,
		hasTouch: touch,
		reducedMotion: 'reduce',
		colorScheme: 'dark',
	};
}

export async function dismissMobileWarning(page) {
	const button = page.locator('.mobile-warning .continue');
	// a dispatched click, not a pointer one: a click parks the mouse mid-screen, and on a touch page
	// that resting pointer then hovers whatever renders under it, opening popovers no finger asked for
	if (await button.isVisible()) await button.dispatchEvent('click');
}
