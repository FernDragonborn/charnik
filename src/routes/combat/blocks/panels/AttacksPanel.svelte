<script lang="ts">
	// Attacks panel body: each weapon/attack row rolls to-hit (with adv/dis via modifier keys) and
	// shows damage + meta. Uses the shared global `.combat-row` layout — no scoped CSS.
	import { _ } from '#lib/i18n/index.ts';
	import { combat } from '../../combat-view-model.svelte';
	import { signed } from '#lib/combat/helpers.ts';
	import {
		attackMeta,
		attackName,
		attackNotes,
		attackPropertyRows,
		formatDamageParts,
		type ExtraAttackRow,
	} from '#lib/combat/attacks.ts';
	import { extraAttackMark } from '#lib/combat/attack-names.ts';
	import { EXTRA_ATTACK_WORD } from '#lib/effects/token-parser.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { why } from '#lib/combat/helpers.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { contextAct } from '#lib/actions/contextAct.ts';
	import { articleHref } from '#lib/combat/row-menu.ts';
	import { describedRules } from '#lib/content/overrides.svelte.ts';
	import DiceIcon from '#lib/components/DiceIcon.svelte';
	import RowSheet from './RowSheet.svelte';
	import type { RowReading } from './row-reading.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { dndzone } from 'svelte-dnd-action';
	import { dragMotion, touchHoldMs, NO_LIBRARY_TAB_STOPS } from '#lib/actions/dragMotion.ts';
	import RowGrip from '../RowGrip.svelte';
	import { pinnedFirst, ROW_PANEL, uniqueRowKeys } from '#lib/combat/row-order.ts';
	import { MINE_KIND } from '#lib/combat/mine.ts';
	import MinePin from '../MinePin.svelte';
	import type { Attack } from '#lib/combat/attacks.ts';
	// the player's own order, applied where it is a view concern; the VM hands over the rows the
	// character actually has, and this reconciles them against what was arranged
	let {
		layoutControls = true,
		only,
	}: {
		layoutControls?: boolean;
		/** Mine's rows of this kind, in Mine's order: those alone, bare, with nothing to arrange. */
		only?: readonly string[];
	} = $props();
	const attacks = $derived(
		only
			? only.flatMap((id) => combat.attacks.find((at) => at.id === id) ?? [])
			: pinnedFirst(
					combat.layout.ordered(ROW_PANEL.attacks, combat.attacks, (a) => a.id),
					(at) => combat.mine.isPinned(MINE_KIND.attack, at.id),
				),
	);

	/** What an extra attack's control says on hover and on focus: what it costs and what it rolls — or,
	 *  once it is made, why it will not fire again this turn. The rule's own text is the menu's. */
	const extraSummary = (extra: ExtraAttackRow, made: boolean): string =>
		made
			? $_('combat.notice.extraAttackMade', { values: { name: extra.name } })
			: $_(
					extra.cost === EXTRA_ATTACK_WORD.bonus
						? 'combat.attacks.extraAttackBonus'
						: 'combat.attacks.extraAttackFree',
					{ values: { damage: formatDamageParts(extra.damageParts, $_) } },
				);

	/** What the menu says of a row: its damage, its notes, then what each property it names does — one
	 *  line each, so the word on the row is never the whole of what the player is told. The hover keeps
	 *  only the notes: a weapon's properties are read where the player asks for them. */
	const rowExplanation = (at: Attack): string =>
		[
			formatDamageParts(at.damageParts, $_),
			attackNotes(at, $_),
			describedRules(attackPropertyRows(at), app.activeLocale),
		]
			.filter(Boolean)
			.join('\n');

	const attackMenu = (at: Attack, e: Event, extra?: ExtraAttackRow) =>
		combat.menus.openRowMenu(
			{
				title: extra?.name ?? attackName(at, $_),
				why: extra
					? [
							extraSummary(extra, combat.economy.isRollUsed(extraAttackMark(at, extra))),
							describedRules(extra.rows, app.activeLocale),
						].join('\n')
					: rowExplanation(at),
				roll: (swing) =>
					extra
						? combat.extraAttackRoll(at, extra, null, swing)
						: combat.attackRoll(at, null, swing),
				opensInTray: true,
				compendium: at.weaponRef ? articleHref(at.weaponRef) : undefined,
				...(extra ? {} : { pin: combat.mine.pinFor(MINE_KIND.attack, at.id) }),
			},
			e,
		);

	let reading = $state<RowReading | null>(null);
	const pressLabel = (name: string) => $_('combat.attacks.press', { values: { name } });
	/** What a row opens: the same words its menu says, and its press at the foot. */
	const read = (at: Attack, event: MouseEvent, extra?: ExtraAttackRow): void => {
		if (!(event.currentTarget instanceof HTMLElement)) return;
		const made = !!extra && combat.economy.isRollUsed(extraAttackMark(at, extra));
		const title = extra?.name ?? attackName(at, $_);
		reading = {
			title,
			text: extra
				? [made ? '' : extraSummary(extra, false), describedRules(extra.rows, app.activeLocale)]
						.filter(Boolean)
						.join('\n')
				: rowExplanation(at),
			refusal: extra && made ? extraSummary(extra, true) : '',
			act: {
				label: pressLabel(title),
				run: (press) =>
					extra ? combat.extraAttackRoll(at, extra, press) : combat.attackRoll(at, press),
			},
			compendium: at.weaponRef ? articleHref(at.weaponRef) : undefined,
			anchor: event.currentTarget,
		};
	};

	/* The order of these rows is the player's — the list itself is derived from what they wield, so
	   the order lives on `ui.rowOrder` and is reconciled against the live rows on every read. The
	   zone's own list stands in mid-drag; the drop is what the character hears about. */
	let dragging = $state<{ id: string; at: Attack }[] | null>(null);
	/* The item carries its ROW. `svelte-dnd-action` inserts a copy of the dragged item as its shadow,
	   and a copy brings the row with it — where a lookup by id found nothing for the shadow, rendered
	   no child for it, and left the library marking a NEIGHBOUR as the placeholder: the row beside the
	   one you picked up went invisible for the length of the drag. */
	const keys = $derived(uniqueRowKeys(attacks.map((at) => at.id)));
	const items = $derived(dragging ?? attacks.map((at, n) => ({ id: keys[n] ?? at.id, at })));
	// one Attack action, N attacks — a property of the character, so it is stated once above the
	// rows rather than repeated on each. Silent at one, which is everybody without the feature.
	const perAction = $derived(combat.sheet?.attacksPerAction);
</script>

{#if perAction && perAction.value > 1 && !only}
	<div class="eyebrow" use:provenance={why(perAction, $_)}>
		{$_('combat.attacksPerAction', { values: { count: perAction.value } })}
	</div>
{/if}

<div
	class="dnd-rows reading-rows"
	data-attack-rows={only ? undefined : ''}
	use:dragMotion={layoutControls}
	use:dndzone={{
		dragDisabled: !layoutControls || !!only,
		items,
		type: 'attack-row',
		// on a finger a drag is TAKEN, not started: hold still and the row becomes yours to move.
		// The wait is shown by `dragMotion`'s ring and must stay its two halves added up.
		delayTouchStart: touchHoldMs(),
		flipDurationMs: 150,
		dropTargetStyle: {},
		...NO_LIBRARY_TAB_STOPS,
		morphDisabled: true,
	}}
	onconsider={(e) => (dragging = e.detail.items)}
	onfinalize={(e) => {
		dragging = null;
		combat.layout.setRowOrder(
			ROW_PANEL.attacks,
			e.detail.items.map((i) => i.id),
		);
	}}
>
	{#each items as item (item.id)}
		{@const at = item.at}
		{#if at}
			<div class="row-wrap" class:has-extras={!!at.extras?.length}>
				{#if layoutControls}
					<RowGrip
						panel={ROW_PANEL.attacks}
						id={at.id}
						name={attackName(at, $_)}
						onmove={(by) =>
							combat.layout.moveRow(
								ROW_PANEL.attacks,
								attacks.map((a) => a.id),
								at.id,
								by,
							)}
					/>
				{/if}
				<!-- the weapon's own line: the row and, where there is one, its grip. Its own box so an
				     extra attack can stand UNDER it without the two sharing a line. -->
				<div
					class="row-line"
					use:contextAct={{ open: (e) => attackMenu(at, e), touch: !layoutControls }}
				>
					<!-- D9: the notes explain a magic weapon's own +X (already folded into toHit/damage) on hover -->
					<button
						class="combat-row reads"
						aria-haspopup="dialog"
						use:provenance={attackNotes(at, $_)}
						onclick={(e) => read(at, e)}
					>
						<span class="row-name">{attackName(at, $_)}</span>
						<span class="combat-row-desc">{formatDamageParts(at.damageParts, $_)}</span><span
							class="combat-row-marker"
						>
							{attackMeta(at, $_)}
						</span>
					</button>
					<MinePin kind={MINE_KIND.attack} id={at.id} name={attackName(at, $_)} />
					<!-- FINESSE-ABILITY: RAW hands the player this choice every swing, and the app used to take
					     it silently. Rendered only where there IS a choice, and BESIDE the row rather than
					     inside it — a control nested in a row-wide button is what cost the keyboard its walk
					     the last time this shape was built. -->
					{#if at.finesse}
						{@const fin = at.finesse}
						{@const other = fin.ability === 'str' ? 'dex' : 'str'}
						<button
							class="finesse-swap"
							onclick={() => combat.inventory.setFinesseAbility(fin.kindId, other)}
							use:provenance={$_('combat.attacks.finesseSwap', {
								values: { other: $_(`abilityName.${other}`) },
							})}
							aria-label={$_('combat.attacks.finesseSwap', {
								values: { other: $_(`abilityName.${other}`) },
							})}
						>
							<!-- BOTH abilities stand, the live one lit: showing only the current
							     one made the control read as one more meta tag, and a player who
							     never pressed it would never learn a choice was there. -->
							<span class="fin-ab" class:on={fin.ability === 'str'}>
								{$_('abilityShort.str')}
							</span><span class="fin-ab" class:on={fin.ability === 'dex'}>
								{$_('abilityShort.dex')}
							</span>
						</button>
					{/if}
					<button
						type="button"
						class="row-press hit"
						data-row-tray
						aria-label={`${pressLabel(attackName(at, $_))} · ${signed(at.toHit)}`}
						use:provenance={pressLabel(attackName(at, $_))}
						onclick={(e) => combat.attackRoll(at, e)}
					>
						<DiceIcon size={14} /><b>{signed(at.toHit)}</b>
					</button>
				</div>
				<!-- EXTRA ATTACKS: one more swing the weapon's own properties allow this turn — Light's with
				     a second Light weapon in hand, Cleave's after a hit. A row of its OWN under the weapon:
				     it is a second thing the player may do, not a mode of the first, and it says what it
				     costs and what it rolls on its face rather than behind a hover. Once made, it stays
				     reachable and says why it will not fire again (ui.md ▸ rule 10). -->
				{#each at.extras ?? [] as extra (extra.property)}
					{@const made = combat.economy.isRollUsed(extraAttackMark(at, extra))}
					<div
						class="extra-line"
						use:contextAct={{ open: (e) => attackMenu(at, e, extra), touch: !layoutControls }}
					>
						<button
							class="extra-attack"
							aria-haspopup="dialog"
							class:is-blocked={made}
							aria-label={$_('combat.attacks.extraAttack', {
								values: { name: extra.name, weapon: attackName(at, $_) },
							})}
							use:provenance={extraSummary(extra, made)}
							onclick={(e) => read(at, e, extra)}
						>
							<Icon name="corner-down-right" size={13} />
							<span class="extra-name">{extra.name}</span>
							<span class="extra-cost">
								{$_(
									extra.cost === EXTRA_ATTACK_WORD.bonus
										? 'combat.attacks.extraCostBonus'
										: 'combat.attacks.extraCostFree',
								)}
							</span>
							<span class="extra-damage">{formatDamageParts(extra.damageParts, $_)}</span>
						</button>
						<button
							type="button"
							class="row-press hit"
							data-row-tray
							aria-disabled={made ? true : undefined}
							aria-label={`${pressLabel(extra.name)} · ${signed(at.toHit)}`}
							use:provenance={extraSummary(extra, made)}
							onclick={(e) => combat.extraAttackRoll(at, extra, e)}
						>
							<DiceIcon size={14} /><b>{signed(at.toHit)}</b>
						</button>
					</div>
				{/each}
			</div>
		{/if}
	{/each}
</div>

{#if reading}<RowSheet {reading} onclose={() => (reading = null)} />{/if}

<style>
	/* A finesse weapon's grip: quiet next to the number it changes, and never mistakable for the
	   damage type beside it — it is the one thing on this row that is a CHOICE rather than a fact. */
	.finesse-swap {
		flex: none;
		align-self: center;
		display: inline-flex;
		padding: 0;
		overflow: hidden;
		border-radius: var(--radius-sm);
		cursor: pointer;
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border-strong);
	}
	.fin-ab {
		padding: var(--space-0-5) var(--space-1-5);
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		letter-spacing: 0.04em;
		color: var(--color-text-muted);
	}
	.fin-ab.on {
		background: var(--color-accent-soft);
		color: var(--color-accent-bright);
	}
	.finesse-swap:hover,
	.finesse-swap:focus-visible {
		border-color: var(--color-accent);
	}
	.row-line {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: stretch;
		gap: var(--space-2);
	}
	.extra-line {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	/* a weapon with an extra attack is two lines: its own, and the attack under it */
	.row-wrap.has-extras {
		flex-direction: column;
	}
	/* An extra attack: a row of its own, hung under its weapon by the turn of the arrow. The name is
	   gold because it is something the turn SPENDS — the colour every other spendable thing on this
	   sheet wears — the cost sits beside it in the meta voice, and the damage stands where the
	   weapon's own does. */
	.extra-attack {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0 calc(-1 * var(--space-2));
		padding: var(--space-1) var(--space-2) var(--space-2) var(--space-5);
		border: 0;
		border-radius: var(--radius);
		background: transparent;
		color: var(--color-text-muted);
		font-size: var(--font-size-xs);
		text-align: start;
		cursor: pointer;
	}
	@container (max-width: 300px) {
		.extra-attack {
			flex-wrap: wrap;
			gap: var(--space-0-5) var(--space-1);
			padding-inline-start: var(--space-2);
		}
		.extra-damage {
			margin-inline-start: 0;
		}
	}
	.extra-attack:hover,
	.extra-attack:focus-visible {
		background: var(--color-surface-2);
	}
	.extra-name {
		font-family: var(--font-display);
		font-weight: 600;
		color: var(--color-resource);
	}
	.extra-damage {
		margin-inline-start: auto;
		font-family: var(--font-mono);
		color: var(--color-text);
	}
</style>
