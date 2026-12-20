/*
 * What the player is pressing with RIGHT NOW: a finger, a mouse, or the keyboard
 * (`docs/internals/ui.md` ▸ A finger, a mouse and a keyboard). What the DEVICE can do — the
 * layout, the size of a press — is a media query's (`FINGER_QUERY`); everything passing reads this
 * instead: the hover feedback, putting the focus back, taking it on open, the number pad over the
 * keyboard. A tablet with a mouse joined is a finger's device that a mouse is driving, and a phone
 * with a keyboard joined is a finger's device being typed on.
 *
 * Installed once, on the document, by the root layout, which also mirrors it onto
 * `<html data-input>` for the stylesheets. Before the first press it is what the device's primary
 * pointer suggests.
 */
import { FINGER_QUERY } from '#lib/config/narrow-window.ts';

export const INPUT = { finger: 'finger', mouse: 'mouse', keyboard: 'keyboard' } as const;
export type Input = (typeof INPUT)[keyof typeof INPUT];

/** A pen presses like a finger: no hover worth lighting, no Tab key behind it. */
const MOUSE_POINTER = 'mouse';
/** What a key reports while an input method composes — the phone's own keyboard, typing. */
const COMPOSING_KEYS = new Set(['Process', 'Unidentified']);
const EDITABLE = 'input, textarea, select, [contenteditable]';

const deviceDefault = (): Input =>
	typeof window !== 'undefined' && window.matchMedia(FINGER_QUERY).matches
		? INPUT.finger
		: INPUT.mouse;

let current = $state<Input>(deviceDefault());

export const inputModality = {
	get current(): Input {
		return current;
	},
	/** The last press was a finger's: no keyboard aid, no hover, the number pad. */
	get byFinger(): boolean {
		return current === INPUT.finger;
	},
};

/**
 * Does this key say a keyboard is in use? A phone's on-screen keyboard sends keys too, but only
 * into the field it types in — so a key in a field counts only when it moves the focus on (Tab),
 * and a key an input method is composing never does.
 */
export function keySaysKeyboard(event: KeyboardEvent): boolean {
	if (event.isComposing || COMPOSING_KEYS.has(event.key)) return false;
	if (event.code === 'Tab') return true;
	const at = event.target;
	return !(at instanceof Element && at.closest(EDITABLE));
}

/** Follow the presses on `root`; the returned function stops. */
export function watchInputModality(root: Document = document): () => void {
	const set = (next: Input) => {
		if (current !== next) current = next;
		if (root.documentElement.dataset.input !== next) root.documentElement.dataset.input = next;
	};
	const onPointer = (event: PointerEvent) => {
		set(event.pointerType === MOUSE_POINTER ? INPUT.mouse : INPUT.finger);
	};
	// a mouse that MOVES is in use before it presses anything — the tablet whose hover it lights
	const onPointerMove = (event: PointerEvent) => {
		if (event.pointerType === MOUSE_POINTER && current !== INPUT.mouse) set(INPUT.mouse);
	};
	const onKey = (event: KeyboardEvent) => {
		if (keySaysKeyboard(event)) set(INPUT.keyboard);
	};
	set(current);
	const phase = { capture: true, passive: true };
	root.addEventListener('pointerdown', onPointer, phase);
	root.addEventListener('pointermove', onPointerMove, phase);
	root.addEventListener('keydown', onKey, phase);
	return () => {
		root.removeEventListener('pointerdown', onPointer, phase);
		root.removeEventListener('pointermove', onPointerMove, phase);
		root.removeEventListener('keydown', onKey, phase);
	};
}

/**
 * Give the focus back to what opened a surface. The browser rings a focus a script puts down when
 * the last thing pressed was a key — and a phone's own keyboard typing a search counts — so after a
 * finger it is put down without the ring, which is the keyboard's.
 */
export function focusBack(
	element: HTMLElement | null | undefined,
	options: FocusOptions = {},
): void {
	element?.focus({ ...options, focusVisible: !inputModality.byFinger });
}
