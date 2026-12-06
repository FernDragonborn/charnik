/**
 * The browser's own Back and Forward keys, for the desktop app: Alt+← / Alt+→, and Cmd+[ / Cmd+] as
 * macOS spells them. A webview does not reliably give them, so the app takes them there; on the web
 * the browser already does, and the page leaves them alone.
 */
export function historyStepOf(
	key: Pick<KeyboardEvent, 'code' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'>,
): -1 | 0 | 1 {
	if (key.ctrlKey || key.shiftKey) return 0;
	if (key.altKey && !key.metaKey) {
		if (key.code === 'ArrowLeft') return -1;
		if (key.code === 'ArrowRight') return 1;
	}
	if (key.metaKey && !key.altKey) {
		if (key.code === 'BracketLeft') return -1;
		if (key.code === 'BracketRight') return 1;
	}
	return 0;
}
