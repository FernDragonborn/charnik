/*
 * The Combat view's menus: where a dropdown opens, and the one dice-tray seam every roll in the app
 * can reach. Split out of the view-model, which is about the character, not about page geometry.
 *
 * Menus anchor under the button that opened them and are RE-MEASURED from it as the page scrolls, so
 * a dropdown travels with its button instead of hanging in the viewport. (Document coordinates were
 * the first answer and the wrong one: `main` is the scroll region here, not the document, so
 * `window.scrollY` is always 0 and an absolutely-placed menu never moved.) The tray seam is the other
 * half: a generic
 * `openDiceTray({label, formula})` raised anywhere in combat has to arrive at THIS tray (pool,
 * advantage, the attack→damage chain) rather than the instant-roll fallback.
 *
 * The view-model keeps `overlay` / `openMenu` / `openDice` as its own names (ui.md ▸ Splitting a large view) — every panel and
 * both sibling subsystems are written against them.
 */
import { parseDamageParts, type MenuKind } from '#lib/combat/helpers.ts';
import { registerDiceTray, type DiceTrayRequest } from '#lib/dice/tray.svelte.ts';
import type { RollJournal } from './roll-journal.svelte';
import type { RowMenuSpec } from '#lib/combat/row-menu.ts';
import { FOCUSABLE } from '#lib/actions/trapFocus.ts';
import { isRowShortcut, ROW_SHORTCUT } from '#lib/actions/contextAct.ts';

/** What the menus need from the sheet around them: somewhere to put a prefilled roll. */
export interface MenuOverlayHost {
	journal: RollJournal;
}

/** An open dropdown: which menu, and where it sits in VIEWPORT coordinates — the placement it opened
 *  with, which the view re-measures from `anchor` on every scroll. Anchored left OR right (whichever
 *  edge the trigger is nearer), never both. */
export interface OpenOverlay {
	kind: MenuKind;
	top: number;
	left: number | null;
	right: number | null;
	/** The button it was opened from, when there was one. Kept so a click on THAT button is not read
	 *  as a click outside the menu — it is the toggle, and closing on it would fight the reopen. */
	anchor?: HTMLElement;
	returnFocus?: HTMLElement;
}

const ROW_CONTROLS = `summary, ${FOCUSABLE}`;
const TRAY_CONTROL = '[data-row-tray]';

export class MenuOverlay {
	constructor(private host: () => MenuOverlayHost) {}

	// menus open as dropdowns anchored under their trigger button (not centered modals)
	overlay = $state<OpenOverlay | null>(null);

	openMenu = (kind: MenuKind, e: Event) => {
		if (typeof window === 'undefined') return; // no DOM to anchor against (SSR, node tests)
		const anchor = e.currentTarget;
		if (anchor instanceof HTMLElement) this.openMenuAt(kind, anchor);
	};

	/** The same menu, under a control other than the one pressed — one standing in a surface that
	 *  closes as the menu opens. */
	openMenuAt = (kind: MenuKind, anchor: HTMLElement) => {
		if (typeof window === 'undefined') return; // no DOM to anchor against (SSR, node tests)
		// the trigger is a TOGGLE: with no backdrop swallowing the click, the button gets it back, and
		// a menu that only ever opened would be one you can't put away with the control you opened it by
		if (this.overlay?.kind === kind && this.overlay.anchor === anchor) {
			this.overlay = null;
			return;
		}
		const r = anchor.getBoundingClientRect();
		const anchorRight = r.left > window.innerWidth / 2;
		this.overlay = {
			kind,
			anchor,
			top: r.bottom + 6,
			left: anchorRight ? null : r.left,
			right: anchorRight ? document.documentElement.clientWidth - r.right : null,
		};
	};

	/** What the open row menu offers; read by the menu while `overlay.kind` is 'row'. */
	rowMenu = $state<RowMenuSpec | null>(null);

	/** Open a row's menu under the row (`internals/ui.md` ▸ Accessibility). */
	openRowMenu = (spec: RowMenuSpec, e: Event) => {
		if (isRowShortcut(e) && e.currentTarget instanceof HTMLElement) {
			if (e.code === ROW_SHORTCUT.pin && spec.pin) {
				e.preventDefault();
				spec.pin.toggle();
			} else if (e.code === ROW_SHORTCUT.tray && spec.opensInTray) {
				e.preventDefault();
				this.openRowTray(e.currentTarget);
			}
			return;
		}
		this.openMenu('row', e);
		const overlay = this.overlay;
		if (overlay?.kind !== 'row' || !overlay.anchor) return;
		this.rowMenu = spec;
		const active = document.activeElement;
		const clicked =
			e.target instanceof Element ? e.target.closest<HTMLElement>(ROW_CONTROLS) : null;
		const trigger = [clicked, active].find(
			(element): element is HTMLElement =>
				element instanceof HTMLElement && overlay.anchor?.contains(element) === true,
		);
		const first = overlay.anchor.querySelector<HTMLElement>(ROW_CONTROLS);
		overlay.returnFocus =
			trigger ??
			(overlay.anchor.matches(ROW_CONTROLS) ? overlay.anchor : (first ?? overlay.anchor));
	};

	openRowTray = (row: HTMLElement) => {
		const control = row.matches(TRAY_CONTROL) ? row : row.querySelector<HTMLElement>(TRAY_CONTROL);
		control?.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
	};

	openDice = (e: Event) => {
		this.host().journal.reset();
		this.openMenu('dice', e);
	};

	/** Open a menu with NO anchor event — a centered dropdown near the top. Used by the D8 tray seam,
	 *  where a request arrives from a generic RollButton that doesn't hand us its DOM node. */
	openMenuCentered = (kind: MenuKind) => {
		if (typeof window === 'undefined') return;
		this.overlay = {
			kind,
			top: 80,
			left: Math.max(8, window.innerWidth / 2 - 150),
			right: null,
		};
	};

	/** D8: the ONE dice-tray seam, implemented by the rich combat tray. Registered on mount (see
	 *  +page), so a generic `openDiceTray({label, formula})` anywhere in combat opens THIS tray (pool,
	 *  advantage, attack→damage chain) instead of the instant-roll fallback. A caller may pass a
	 *  pre-split `pool`/`mod`; otherwise the formula↔pool adapter (`parseDamageParts`) fills the tray. */
	handleTrayRequest = (req: DiceTrayRequest) => {
		const [parsed] = req.pool ? [] : parseDamageParts(req.formula);
		const pool = req.pool ?? parsed?.pool ?? {};
		const mod = req.mod ?? parsed?.mod ?? 0;
		// A request with no d20 is a QUANTITY, not a verdict: a compendium "8d6 fire" is damage, and a
		// test line would give it an advantage toggle and a to-hit total. Every caller that means a
		// test has a d20 in its pool, so the pool IS the signal — no extra field on the seam.
		if (!pool[20]) {
			this.host().journal.prefill({
				label: req.label,
				damage: [{ dice: pool, mod, type: parsed?.type ?? '' }],
			});
			this.openMenuCentered('dice');
			return;
		}
		this.host().journal.prefill({
			label: req.label,
			test: { dice: pool, mod, advantage: req.advantage ?? 0, mods: req.mods ?? {} },
			...(req.queuedDamage
				? {
						damage: [
							{
								dice: req.queuedDamage.dice,
								mod: req.queuedDamage.mod,
								type: '',
								...(req.queuedDamage.mods ? { mods: req.queuedDamage.mods } : {}),
							},
						],
					}
				: {}),
		});
		this.openMenuCentered('dice');
	};

	/** Register this tray as the live `DiceTrayRequest` handler; returns an unregister fn (called on
	 *  combat unmount so leaving the route restores the instant-roll fallback). */
	registerTray = () => registerDiceTray(this.handleTrayRequest);
}
