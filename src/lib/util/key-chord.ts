/*
 * A key chord as the player's own keyboard prints it: Ctrl on Windows and Linux, ⌘ on a Mac. Only for
 * a shortcut whose handler takes Cmd as well as Ctrl. Some take Ctrl alone, because macOS keeps the
 * Cmd chord for itself (Cmd+Shift+3 is a screenshot), and their hints say Ctrl everywhere.
 */
export const onMac = typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac');

/** The main key as a Mac prints it, where that differs. */
const MAC_KEYS: Record<string, string> = { Enter: '↩' };

export function commandChord(
	key: string,
	{ shift = false, mac = onMac }: { shift?: boolean; mac?: boolean } = {},
): string {
	return mac
		? // isolated: the signs have no direction of their own, and a right-to-left line would turn them round
			`\u2066${shift ? '⇧' : ''}⌘${MAC_KEYS[key] ?? key}\u2069`
		: `Ctrl+${shift ? 'Shift+' : ''}${key}`;
}
