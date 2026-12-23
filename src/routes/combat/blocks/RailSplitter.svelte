<script lang="ts" module>
	/** The least either part keeps, so a drag can never bury the head or the log — and the log keeps
	 *  it before any drag too (`CombatRail`). */
	export const KEEP_PX = 96;
</script>

<script lang="ts">
	// The border between the rail's head and its log, moved by a drag or by ↑/↓ while focused. The
	// height it leaves is the player's (`app.railHeadHeight`), and a double click gives the head back
	// its first share of the rail.
	import { _ } from '#lib/i18n/index.ts';
	import { app } from '#lib/stores/app.svelte.ts';

	let { head, rail }: { head: HTMLElement | null; rail: HTMLElement | null } = $props();
	const KEY_STEP_PX = 24;

	let from: { y: number; height: number } | null = null;
	const limit = (height: number) =>
		Math.round(Math.min(Math.max(height, KEEP_PX), (rail?.clientHeight ?? height) - KEEP_PX));
	const current = () => head?.getBoundingClientRect().height ?? 0;

	function onpointerdown(e: PointerEvent) {
		if (e.button !== 0) return;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		from = { y: e.clientY, height: current() };
	}
	function onpointermove(e: PointerEvent) {
		if (from) app.railHeadHeight = limit(from.height + e.clientY - from.y);
	}
	const onpointerup = () => (from = null);
	function onkeydown(e: KeyboardEvent) {
		const by = e.key === 'ArrowUp' ? -KEY_STEP_PX : e.key === 'ArrowDown' ? KEY_STEP_PX : 0;
		if (!by) return;
		e.preventDefault();
		app.railHeadHeight = limit(current() + by);
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	class="rail-splitter"
	role="separator"
	aria-orientation="horizontal"
	aria-label={$_('combat.rail.border')}
	aria-valuenow={Math.round(app.railHeadHeight ?? current())}
	aria-valuemin={KEEP_PX}
	aria-valuemax={(rail?.clientHeight ?? KEEP_PX * 2) - KEEP_PX}
	tabindex="0"
	{onpointerdown}
	{onpointermove}
	{onpointerup}
	onpointercancel={onpointerup}
	ondblclick={() => (app.railHeadHeight = null)}
	{onkeydown}
></div>

<style>
	.rail-splitter {
		flex: none;
		height: var(--space-2);
		cursor: row-resize;
		touch-action: none;
		position: relative;
		border-block: var(--border-thin) solid var(--color-border);
	}
	.rail-splitter::after {
		content: '';
		position: absolute;
		inset-inline: 45%;
		inset-block: var(--space-0-5);
		border-radius: var(--radius-sm);
		background: var(--color-border-strong);
	}
	.rail-splitter:hover::after,
	.rail-splitter:focus-visible::after {
		background: var(--color-text-muted);
	}
</style>
