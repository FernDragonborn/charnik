<script lang="ts">
	// Actions panel body: one ordered list of everything the character can DO on a turn — standard
	// actions (Show/hide-filtered), feature-granted rollables (Sneak Attack, Bardic Inspiration…) and
	// resource spend-options (Ki → Flurry) with a cost chip. Three kinds, one order the player owns.
	import { tick } from 'svelte';
	import { playLayout, PLAY_LAYOUT } from '../../play-layout.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { provenance } from '#lib/actions/provenance.ts';
	import { contextAct } from '#lib/actions/contextAct.ts';
	import { rowGrid } from '#lib/actions/rowGrid.ts';
	import DialogShell from '#lib/components/DialogShell.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import DiceIcon from '#lib/components/DiceIcon.svelte';
	import RowSheet from './RowSheet.svelte';
	import type { RowReading } from './row-reading.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { combat } from '../../combat-view-model.svelte';
	import { dndzone } from 'svelte-dnd-action';
	import { dragMotion, touchHoldMs, NO_LIBRARY_TAB_STOPS } from '#lib/actions/dragMotion.ts';
	import RowGrip from '../RowGrip.svelte';
	import AttacksPanel from './AttacksPanel.svelte';
	import SpellsPanel from './SpellsPanel.svelte';
	import { movedOrder, orderRows, reorderRowSubset, ROW_PANEL } from '#lib/combat/row-order.ts';
	import { MINE_KIND } from '#lib/combat/mine.ts';
	import MinePin from '../MinePin.svelte';
	import { why, type StandardAction } from '#lib/combat/helpers.ts';
	import { ACTION_DEFAULT, ATTACK_ACTION_ID } from '#lib/combat/actions.ts';
	import { ROLL_SWING, type RollSwing, type RowMenuSpec } from '#lib/combat/row-menu.ts';
	import { ACTION_TYPE_SLOT, OPTION_SPENDS_SLOT } from '#lib/play/options.ts';
	/** The three things this panel lists. A player sees one list of things they can do, so they order
	 *  one list: a spend-option that opens the character's whole turn has as much claim to the top as
	 *  Dash does. The kind rides on the row because each renders differently, not because each sorts
	 *  differently. */
	let {
		layoutControls = true,
		phone = false,
		only,
	}: {
		layoutControls?: boolean;
		phone?: boolean;
		/** Mine's rows of this kind, in Mine's order: those alone, bare, with nothing to arrange. */
		only?: readonly string[];
	} = $props();
	const ROW_KIND = { action: 'action', roll: 'roll', spend: 'spend' } as const;
	const GROUP = { action: 'action', bonus: 'bonus', reaction: 'reaction', other: 'other' } as const;
	const COST_GROUPS = [
		{ id: GROUP.action, label: 'combat.turn.action' },
		{ id: GROUP.bonus, label: 'combat.actions.bonus' },
		{ id: GROUP.reaction, label: 'combat.turn.reaction' },
		{ id: GROUP.other, label: 'combat.actions.other' },
	] as const;
	type CostGroup = (typeof COST_GROUPS)[number]['id'];
	const STANDARD_SHEET_ORDER = [
		'dash',
		'disengage',
		'dodge',
		'help',
		'ready',
		'utilize',
		'hide',
		'search',
		'study',
		'grapple',
		'shove',
	];
	const EXAMPLE_ACTION_IDS: readonly string[] = ['dash', 'dodge', 'hide'];
	type FeatureRoll = (typeof combat.granted.featureRolls)[number];
	type SpendOption = (typeof combat.granted.resourceOptions)[number];
	type ActionRow =
		| { kind: typeof ROW_KIND.action; id: string; a: StandardAction }
		| { kind: typeof ROW_KIND.roll; id: string; r: FeatureRoll }
		| { kind: typeof ROW_KIND.spend; id: string; o: SpendOption };

	/* A standard action keeps its bare id, so an order saved before the other two joined it still
	   applies; the newcomers carry their kind, since nothing guarantees a resource option and an
	   action do not share a name. */
	const allRows = $derived(
		combat.layout.ordered(
			ROW_PANEL.actions,
			[
				...combat.actionList.visibleActions
					.filter((a) => a.byDefault === ACTION_DEFAULT.shown)
					.map((a): ActionRow => ({ kind: ROW_KIND.action, id: a.id, a })),
				...combat.granted.featureRolls.map((r): ActionRow => ({
					kind: ROW_KIND.roll,
					id: `roll:${r.id}:${r.source}`,
					r,
				})),
				...combat.granted.resourceOptions.map((o): ActionRow => ({
					kind: ROW_KIND.spend,
					id: `spend:${o.id}`,
					o,
				})),
				// a row the character starts without goes after everything the character actually has
				...combat.actionList.visibleActions
					.filter((a) => a.byDefault === ACTION_DEFAULT.hidden)
					.map((a): ActionRow => ({ kind: ROW_KIND.action, id: a.id, a })),
			],
			(row) => row.id,
		),
	);
	const rows = $derived(
		only ? only.flatMap((id) => allRows.find((row) => row.id === id) ?? []) : allRows,
	);
	let dragging = $state<{ group: CostGroup | null; items: ActionRow[] } | null>(null);
	/** What a row costs the turn, as the group it stands in. A granted roll says no cost of its own: the
	 *  hit or the turn it rides on has paid for it. */
	const groupOf = (row: ActionRow): CostGroup => {
		if (row.kind === ROW_KIND.roll) return GROUP.other;
		return (
			ACTION_TYPE_SLOT[row.kind === ROW_KIND.spend ? row.o.actionType : row.a.cost] ?? GROUP.other
		);
	};
	const costGroups = $derived(
		COST_GROUPS.map((group) => ({
			...group,
			rows: rows.filter((row) => groupOf(row) === group.id),
		})),
	);
	/** The phone keeps the standard actions behind one row of their own. */
	const phoneGroups = $derived(
		costGroups.map((group) => ({
			...group,
			rows: group.rows.filter((row) => row.kind !== ROW_KIND.action),
		})),
	);
	const isSpent = (group: CostGroup): boolean => {
		const play = combat.character?.play;
		return (
			group !== GROUP.other && !!play?.inCombat && play.turn[group] >= combat.economy.slotMax[group]
		);
	};
	const standardActions = $derived(
		orderRows(
			rows.flatMap((row) =>
				row.kind === ROW_KIND.action && row.id !== ATTACK_ACTION_ID ? [row.a] : [],
			),
			(action) => action.id,
			combat.layout.rowOrder(ROW_PANEL.actions) ?? STANDARD_SHEET_ORDER,
		),
	);
	const standardSummary = $derived.by(() => {
		const examples = [
			...standardActions.filter((action) => EXAMPLE_ACTION_IDS.includes(action.id)),
			...standardActions.filter((action) => !EXAMPLE_ACTION_IDS.includes(action.id)),
		].slice(0, EXAMPLE_ACTION_IDS.length);
		const names = examples.map((action) => $_(action.nameKey));
		const count = standardActions.length - names.length;
		const list = new Intl.ListFormat(app.activeLocale, { type: count ? 'unit' : 'conjunction' });
		return count
			? $_('combat.actions.standardMore', { values: { names: list.format(names), count } })
			: list.format(names);
	});
	let standardOpen = $state(false);
	const closeStandard = () => (standardOpen = false);
	const chooseStandard = (action: StandardAction, swing: RollSwing = ROLL_SWING.straight) => {
		combat.actionList.actionClick(action, swing);
		closeStandard();
	};
	const nameOf = (row: ActionRow) =>
		row.kind === ROW_KIND.action
			? $_(row.a.nameKey)
			: row.kind === ROW_KIND.roll
				? row.r.label
				: row.o.name;

	/** The spells a bonus action or a reaction casts, by their group: what the character can do with
	 *  one is asked here, and a caster's answer is mostly spells. Unprepared ones stay in Spells. */
	const spellsOf = $derived.by(() => {
		const ready = combat.spellList.spellGroups
			.flatMap((group) => group.rows)
			.filter((row) => row.prepState || row.level === 0);
		const refs = (icon: 'bonus' | 'react') => [
			...new Set(ready.filter((row) => row.castTimeIcon === icon).map((row) => row.ref)),
		];
		return { [GROUP.bonus]: refs('bonus'), [GROUP.reaction]: refs('react') };
	});

	function actionMenu(row: ActionRow, event: Event, inStandardSheet = false): void {
		const title = nameOf(row);
		const use = $_('combat.rowMenu.useAction');
		let spec: RowMenuSpec;
		switch (row.kind) {
			case ROW_KIND.action: {
				const { a } = row;
				const check = a.skill ? combat.sheet?.skills[a.skill] : undefined;
				const perform = (input: Event | RollSwing) => {
					if (inStandardSheet) chooseStandard(a, typeof input === 'number' ? input : undefined);
					else combat.actionList.actionClick(a, input);
				};
				spec = {
					title,
					why: [$_(a.descKey), check ? why(check, $_) : ''].filter(Boolean).join('\n'),
					...(a.roll
						? { roll: perform }
						: a.id !== ATTACK_ACTION_ID
							? { acts: [{ label: use, run: perform }] }
							: {}),
				};
				break;
			}
			case ROW_KIND.roll:
				spec = {
					title,
					why: [row.r.formula, row.r.source].join('\n'),
					acts: [
						{ label: $_('combat.rowMenu.roll'), run: () => combat.granted.rollFeature(row.r) },
					],
				};
				break;
			case ROW_KIND.spend:
				spec = {
					title,
					acts: [{ label: use, run: () => combat.activateResourceOption(row.o) }],
				};
				break;
		}
		combat.menus.openRowMenu({ ...spec, pin: combat.mine.pinFor(MINE_KIND.action, row.id) }, event);
	}

	let reading = $state<RowReading | null>(null);
	/** What a row's press does, said by its name: an action is used, a die is rolled. */
	const pressLabel = (row: ActionRow) => {
		const rolls = row.kind === ROW_KIND.roll || (row.kind === ROW_KIND.action && !!row.a.roll);
		return $_(rolls ? 'combat.actions.rollPress' : 'combat.actions.usePress', {
			values: { name: nameOf(row) },
		});
	};
	/** Why a spend-option cannot be used now; empty when it can, and for the rows nothing blocks. */
	const refusalOf = (row: ActionRow): string => {
		if (row.kind !== ROW_KIND.spend) return '';
		if (!row.o.available) return $_('combat.actions.unavailable');
		return row.o.cost !== 'x' && row.o.left < row.o.cost
			? $_('combat.actions.cantAfford', { values: { resource: row.o.resourceName } })
			: '';
	};
	const perform = (row: ActionRow, event: MouseEvent): void => {
		if (row.kind === ROW_KIND.action) combat.actionList.actionClick(row.a, event);
		else if (row.kind === ROW_KIND.roll) combat.granted.rollFeature(row.r);
		else combat.activateResourceOption(row.o);
	};
	const textOf = (row: ActionRow): string => {
		if (row.kind === ROW_KIND.roll) return [row.r.formula, row.r.source].join('\n');
		if (row.kind === ROW_KIND.spend) return row.o.description;
		const check = row.a.skill ? combat.sheet?.skills[row.a.skill] : undefined;
		return [$_(row.a.descKey), check ? why(check, $_) : ''].filter(Boolean).join('\n');
	};
	/** The Attack action is made from an attack's own row, so its press goes to those rows: the panel is
	 *  opened if it was folded, and the first attack takes the focus. */
	async function goToAttacks(): Promise<void> {
		if (combat.layout.collapsed[ROW_PANEL.attacks]) combat.layout.toggle(ROW_PANEL.attacks);
		await tick();
		const first = document.querySelector<HTMLElement>('[data-attack-rows] .combat-row');
		first?.focus({ preventScroll: true, focusVisible: true });
		first?.scrollIntoView({ block: 'center' });
	}
	const acts = (row: ActionRow) => row.id !== ATTACK_ACTION_ID;
	function read(row: ActionRow, event: MouseEvent): void {
		if (!(event.currentTarget instanceof HTMLElement)) return;
		reading = {
			title: nameOf(row),
			text: textOf(row),
			refusal: refusalOf(row),
			...(acts(row)
				? { act: { label: pressLabel(row), run: (press: MouseEvent) => perform(row, press) } }
				: {}),
			anchor: event.currentTarget,
		};
	}

	function applyOrder(order: string[], group: CostGroup | null): void {
		if (group === null) {
			combat.layout.setRowOrder(ROW_PANEL.actions, order);
			return;
		}
		// The phone only moves rows within a category. Keep the other categories' positions and
		// any saved ids from rows that the visibility filter leaves out.
		const saved = combat.layout.rowOrder(ROW_PANEL.actions);
		combat.layout.setRowOrder(
			ROW_PANEL.actions,
			reorderRowSubset(
				rows.map((row) => row.id),
				saved,
				order,
			),
		);
	}
</script>

{#if only}
	{@render actionRows(rows, null)}
{:else if phone}
	{#each phoneGroups as group (group.id)}
		{#if group.id !== GROUP.other || group.rows.length}
			{@const label = $_(group.label)}
			{@const slot = group.id === GROUP.other ? null : group.id}
			{@const spells =
				group.id === GROUP.bonus || group.id === GROUP.reaction ? spellsOf[group.id] : []}
			{@const spent = isSpent(group.id)}
			<details open class="play-group">
				<summary
					use:provenance={spent
						? $_('combat.actions.spentGroup', { values: { label } })
						: undefined}
				>
					{#if slot}<span class="turn-pip pip-{slot}" class:used={spent} aria-hidden="true"
						></span>{/if}
					{label}<Icon name="chevron-down" />
				</summary>
				{#if group.id === GROUP.action}
					<AttacksPanel {layoutControls} />
					{#if standardActions.length}
						<button
							type="button"
							class="combat-row standard-actions"
							aria-haspopup="dialog"
							aria-expanded={standardOpen}
							onclick={() => (standardOpen = true)}
						>
							<span class="row-name">{$_('combat.actions.standard')}</span>
							<Icon name="chevron-right" />
							<span class="combat-row-desc">{standardSummary}</span>
						</button>
					{/if}
				{:else if !group.rows.length && !spells.length}
					<p class="empty-action-group">{$_('combat.actions.emptyGroup')}</p>
				{/if}
				{@render actionRows(group.rows, group.id)}
				{#if spells.length && combat.sheet}
					<SpellsPanel s={combat.sheet} layoutControls={false} only={spells} />
				{/if}
			</details>
		{/if}
	{/each}
	{#if standardOpen}
		<DialogShell
			titleId="phone-standard-actions"
			title={$_('combat.actions.standard')}
			subtitle={$_('combat.actions.standardPrompt')}
			width="100%"
			bottom
			onDismiss={closeStandard}
		>
			<div
				class="dialog-body standard-list"
				role="group"
				aria-labelledby="phone-standard-actions"
				use:rowGrid={'.standard-action-pick'}
			>
				{#each standardActions as action (action.id)}
					<button
						class="combat-row standard-action-pick"
						type="button"
						use:contextAct={{
							touch: true,
							open: (event) =>
								actionMenu({ kind: ROW_KIND.action, id: action.id, a: action }, event, true),
						}}
						onclick={() => chooseStandard(action)}
					>
						<span class="row-name">{$_(action.nameKey)}</span>
						<span class="combat-row-desc">{$_(action.descKey)}</span>
						{#if action.hint}
							{@const check = action.skill ? combat.sheet?.skills[action.skill] : undefined}
							<span class="combat-row-hint" use:provenance={check ? why(check, $_) : undefined}>
								{action.hint}
							</span>
						{/if}
					</button>
				{/each}
			</div>
		</DialogShell>
	{/if}
{:else}
	{#each costGroups as group (group.id)}
		{#if group.rows.length}
			<!-- the cost is said once, over the rows that share it: on every row it was one mark many times -->
			<h3 class="cost-heading eyebrow">
				{#if group.id !== GROUP.other}<span
						class="turn-pip pip-{group.id}"
						class:used={isSpent(group.id)}
						aria-hidden="true"
					></span>{/if}
				{$_(group.label)}
			</h3>
			{@render actionRows(group.rows, group.id)}
		{/if}
	{/each}
{/if}

{#snippet cost(row: ActionRow, group: CostGroup | null)}
	<!-- said by the group's heading; a row standing alone (Mine) says it itself -->
	{#if row.kind !== ROW_KIND.roll && (group === null || group === GROUP.other)}
		{@const type = row.kind === ROW_KIND.action ? row.a.cost : row.o.actionType}
		<!-- a closed vocabulary reads from the catalog; `bonus_action` is not the word every
		     language uses, and it is not even the word English uses on the rest of this sheet -->
		<span class="combat-row-marker">{$_(`combat.actionType.${type}`)}</span>
	{/if}
{/snippet}

{#snippet actionRows(list: ActionRow[], group: CostGroup | null)}
	{@const items = dragging?.group === group ? dragging.items : list}
	<div
		class="dnd-rows reading-rows"
		use:dragMotion={layoutControls}
		use:dndzone={{
			dragDisabled: !layoutControls || !!only,
			items,
			type: group === null ? 'action-row' : `action-row-${group}`,
			// on a finger a drag is TAKEN, not started: hold still and the row becomes yours to move.
			// The wait is shown by `dragMotion`'s ring and must stay its two halves added up.
			delayTouchStart: touchHoldMs(),
			flipDurationMs: 150,
			dropTargetStyle: {},
			...NO_LIBRARY_TAB_STOPS,
			morphDisabled: true,
		}}
		onconsider={(e) => (dragging = { group, items: e.detail.items })}
		onfinalize={(e) => {
			dragging = null;
			applyOrder(
				e.detail.items.map((i) => i.id),
				group,
			);
		}}
	>
		{#each items as row (row.id)}
			{@const refusal = refusalOf(row)}
			{@const used = row.kind === ROW_KIND.roll && combat.economy.isRollUsed(row.r.id)}
			<div
				class="row-wrap"
				use:contextAct={{ open: (e) => actionMenu(row, e), touch: !layoutControls }}
			>
				{#if layoutControls}
					<RowGrip
						panel={ROW_PANEL.actions}
						id={row.id}
						name={nameOf(row)}
						onmove={(by) =>
							applyOrder(
								movedOrder(
									list.map((x) => x.id),
									row.id,
									by,
								),
								group,
							)}
					/>
				{/if}
				<button
					class="combat-row reads action-description"
					class:is-blocked={!!refusal || used}
					aria-haspopup="dialog"
					onclick={(event) => read(row, event)}
				>
					<span class="row-name">{nameOf(row)}</span>
					{#if row.kind === ROW_KIND.action}
						<span class="combat-row-desc">{$_(row.a.descKey)}</span>
						{@render cost(row, group)}
					{:else if row.kind === ROW_KIND.roll}
						<!-- feature-granted rollables (Sneak Attack Nd6, Bardic Inspiration die).
						     The expr is already resolved to a formula in derive; the press opens the
						     dice tray via the seam. -->
						<span class="combat-row-desc">{row.r.source}</span>
					{:else}
						{@const o = row.o}
						<!-- a resource spend-option (Ki → Flurry of Blows…) with a cost chip -->
						{#if o.cost === 'x' || o.cost > 0}
							<span class="combat-row-hint">
								<span class="cost-chip">
									{`${o.cost === 'x' ? 'X' : o.cost} ${o.resourceName}`}
								</span>
							</span>
						{:else if o.action.split(';').includes(OPTION_SPENDS_SLOT)}
							<span class="combat-row-hint">
								<span class="cost-chip">{$_('combat.actions.costSlot')}</span>
							</span>
						{/if}
						<span class="combat-row-desc">{o.description}</span>
						{@render cost(row, group)}
					{/if}
				</button>
				<!-- "used this turn" sets itself only for a roll whose row SAYS it is once per turn (Sneak
				     Attack), where the roll lands; for every other it is the player's mark, and it is theirs
				     to lift either way. Shown only while a turn is being tracked, because that is what
				     clears it. -->
				{#if row.kind === ROW_KIND.roll && combat.character?.play.inCombat}
					<button
						class="used-mark"
						class:on={used}
						aria-pressed={used}
						use:provenance={$_('combat.panel.usedThisTurn')}
						onclick={() => combat.economy.toggleRollUsed(row.r.id)}
					>
						{$_('combat.panel.usedThisTurn')}
					</button>
				{/if}
				<MinePin kind={MINE_KIND.action} id={row.id} name={nameOf(row)} />
				{#if acts(row)}
					{@const formula =
						row.kind === ROW_KIND.roll
							? row.r.formula
							: row.kind === ROW_KIND.action
								? row.a.hint
								: ''}
					<!-- blocked with `aria-disabled`, never `disabled`: it has to say WHY, and a disabled control
					     takes neither hover nor focus (ui.md ▸ rule 10). The click still lands, and the executor
					     refuses it with the same sentence. -->
					<button
						type="button"
						class="row-press"
						class:hit={!!formula}
						aria-disabled={!!refusal || undefined}
						aria-label={[pressLabel(row), formula].filter(Boolean).join(' · ')}
						use:provenance={refusal || pressLabel(row)}
						onclick={(event) => perform(row, event)}
					>
						{#if formula}<DiceIcon size={14} /><b>{formula}</b>{:else}{$_(
								'combat.actions.use',
							)}{/if}
					</button>
				{:else if !only || playLayout.current === PLAY_LAYOUT.wide}
					<!-- in Mine the attacks may stand behind another tab, so there is nowhere to go to -->
					<button
						type="button"
						class="row-press"
						aria-label={$_('combat.actions.toAttacksName')}
						use:provenance={$_('combat.actions.toAttacksName')}
						onclick={goToAttacks}
					>
						{$_('combat.actions.toAttacks')}
					</button>
				{/if}
			</div>
		{/each}
	</div>
{/snippet}

{#if reading}<RowSheet {reading} onclose={() => (reading = null)} />{/if}

<style>
	.row-wrap {
		gap: var(--space-2);
	}
	.cost-heading {
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
		margin: var(--space-2) 0 var(--space-1);
		font-weight: 400;
	}
	.cost-heading:first-child {
		margin-top: 0;
	}
	/* a heading, not a thing to press: the glow stays the turn strip's */
	.cost-heading .turn-pip {
		filter: none;
	}
	.used-mark {
		flex: none;
		align-self: center;
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		text-transform: uppercase;
		letter-spacing: 0.05em;
		padding: var(--space-0-5) var(--space-1-5);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-full);
		background: transparent;
		color: var(--color-text-muted);
		cursor: pointer;
	}
	.used-mark.on {
		border-color: var(--color-resource);
		color: var(--color-resource);
	}
	/* a cost stands beside the name, so a long description takes the whole line under both */
	@container (300px < width <= 500px) {
		.action-description:has(.combat-row-hint) .combat-row-marker {
			grid-area: 2 / 2;
		}
		.action-description:has(.combat-row-hint) .combat-row-desc {
			grid-column: 1 / -1;
			grid-row: 3;
		}
	}
	.standard-actions {
		width: 100%;
		cursor: pointer;
	}
	.standard-actions :global(svg) {
		grid-column: 2;
		grid-row: 1 / span 2;
		align-self: center;
	}
	.standard-actions:dir(rtl) :global(svg) {
		scale: -1 1;
	}
	.standard-action-pick {
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr) auto;
		align-items: center;
		width: 100%;
		min-block-size: var(--space-6);
		cursor: pointer;
	}
	.standard-list {
		gap: 0;
	}
	.empty-action-group {
		margin: var(--space-1) 0;
		color: var(--color-text-muted);
		font-size: var(--font-size-sm);
	}
</style>
