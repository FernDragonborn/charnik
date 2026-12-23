<script lang="ts">
	// Mine: the rows the player pinned, from every panel, on one surface (`internals/ui.md` ▸ Mine).
	// Each run of one kind is drawn by that kind's own panel, given only its rows, so a pinned row in
	// Mine is the very row its panel shows. Arranging it is choosing how it is ordered: by kind, or by
	// hand across kinds.
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { localizedName } from '#lib/content/detail.ts';
	import { featureKey } from '#lib/character/features.ts';
	import { attackName } from '#lib/combat/attacks.ts';
	import { sayRollName } from '#lib/combat/roll.ts';
	import { abilityCheckRoll, abilityOf, savingThrowRoll } from '#lib/combat/sheet-roll-specs.ts';
	import {
		MINE_KIND,
		MINE_ORDER,
		MINE_ROW_ORDER,
		mineKey,
		starterEntries,
		type MineEntry,
	} from '#lib/combat/mine.ts';
	import { movedOrder } from '#lib/combat/row-order.ts';
	import { dragMotion, NO_LIBRARY_TAB_STOPS, touchHoldMs } from '#lib/actions/dragMotion.ts';
	import Switch from '#lib/components/Switch.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { dndzone } from 'svelte-dnd-action';
	import { combat } from '../combat-view-model.svelte';
	import AttacksPanel from './panels/AttacksPanel.svelte';
	import ActionsPanel from './panels/ActionsPanel.svelte';
	import SpellSlotCells from './panels/SpellSlotCells.svelte';
	import SpellsPanel from './panels/SpellsPanel.svelte';
	import FeaturesPanel from './panels/FeaturesPanel.svelte';
	import SkillsPanel from './panels/SkillsPanel.svelte';
	import InventoryPanel from './panels/InventoryPanel.svelte';
	import Abilities from './Abilities.svelte';
	import ResourceChip from './ResourceChip.svelte';
	import RowGrip from './RowGrip.svelte';

	let {
		s,
		phone = false,
		column = false,
		ordering = false,
	}: {
		s: CharacterSheet;
		phone?: boolean;
		column?: boolean;
		/** Mine's own Arrange, where the layout has none (the wide desktop's rail). */
		ordering?: boolean;
	} = $props();

	const mine = $derived(combat.mine);
	const firstSpellRun = $derived(mine.runs.findIndex((run) => run.kind === MINE_KIND.spell));
	const arranging = $derived(combat.layout.arranging || ordering);
	const grouped = $derived(mine.order === MINE_ORDER.kind);

	/** What a pinned row is called, for the arrange list; empty when the row is gone from the sheet. */
	function entryName({ kind, id }: MineEntry): string {
		switch (kind) {
			case MINE_KIND.attack: {
				const at = combat.attacks.find((a) => a.id === id);
				return at ? attackName(at, $_) : '';
			}
			case MINE_KIND.spell:
				return (
					combat.spellList.spellGroups.flatMap((g) => g.rows).find((r) => r.ref === id)?.name ?? ''
				);
			case MINE_KIND.action: {
				const action = combat.actionList.visibleActions.find((a) => a.id === id);
				if (action) return $_(action.nameKey);
				const roll = combat.granted.featureRolls.find((r) => `roll:${r.id}:${r.source}` === id);
				if (roll) return roll.label;
				return combat.granted.resourceOptions.find((o) => `spend:${o.id}` === id)?.name ?? '';
			}
			case MINE_KIND.feature: {
				const f = combat.featureView.visible.find((x) => featureKey(x) === id);
				return f ? localizedName(f.row, app.activeLocale) : '';
			}
			case MINE_KIND.resource:
				return s.resources.find((r) => r.id === id)?.name ?? '';
			case MINE_KIND.skill:
				return $_(`skillName.${id}`);
			case MINE_KIND.check:
			case MINE_KIND.save: {
				const ab = abilityOf(id);
				if (!ab) return '';
				const spec = kind === MINE_KIND.save ? savingThrowRoll(ab, s) : abilityCheckRoll(ab, s);
				return sayRollName(spec.name, $_);
			}
			case MINE_KIND.item:
				return combat.inventory.rows.find((r) => r.entry.iid === id)?.name ?? '';
		}
	}

	const spellRows = $derived(combat.spellList.spellGroups.flatMap((g) => g.rows));
	/** Pools a spell's own row already counts: a second row for one would say the same number twice. */
	const countedOnSpells = $derived(
		new Set(spellRows.flatMap((row) => combat.ownUses(row).map(({ pool }) => pool.id))),
	);
	const starter = $derived(
		mine.offersStarter
			? starterEntries({
					attacks: combat.attacks,
					spells: spellRows,
					resourceIds: s.resources.map((r) => r.id).filter((id) => !countedOnSpells.has(id)),
				})
			: [],
	);
	const starterNames = $derived(starter.map(entryName).filter(Boolean).join(', '));

	type ArrangeItem = { id: string; name: string };
	const arrangeItems = $derived(
		mine.entries.flatMap((entry) => {
			const name = entryName(entry);
			return name ? [{ id: mineKey(entry), name }] : [];
		}),
	);
	let dragging = $state<ArrangeItem[] | null>(null);
	const shownItems = $derived(dragging ?? arrangeItems);
</script>

{#if arranging}
	<div class="mine-arrange">
		<div class="mine-order">
			<Switch
				on={grouped}
				title={$_('combat.mine.groupByKind')}
				onclick={() => mine.setOrder(grouped ? MINE_ORDER.free : MINE_ORDER.kind)}
			/>
			<span>{$_('combat.mine.groupByKind')}</span>
		</div>
		{#if !grouped}
			<div
				class="dnd-rows"
				aria-label={$_('combat.panel.mine')}
				role="list"
				use:dragMotion={true}
				use:dndzone={{
					items: shownItems,
					type: MINE_ROW_ORDER,
					delayTouchStart: touchHoldMs(),
					flipDurationMs: 150,
					dropTargetStyle: {},
					...NO_LIBRARY_TAB_STOPS,
					morphDisabled: true,
				}}
				onconsider={(e) => (dragging = e.detail.items)}
				onfinalize={(e) => {
					dragging = null;
					mine.setRowOrder(e.detail.items.map((item) => item.id));
				}}
			>
				{#each shownItems as item (item.id)}
					<div class="row-wrap mine-arrange-row" role="listitem">
						<RowGrip
							panel={MINE_ROW_ORDER}
							id={item.id}
							name={item.name}
							onmove={(by) =>
								mine.setRowOrder(
									movedOrder(
										arrangeItems.map((x) => x.id),
										item.id,
										by,
									),
								)}
						/>
						<span class="row-name">{item.name}</span>
					</div>
				{/each}
			</div>
		{/if}
	</div>
{/if}

{#if !arranging || grouped}
	{#each mine.runs as run, index (`${index}:${run.kind}`)}
		{@const stilled = combat.dead && run.kind !== MINE_KIND.item}
		<div class="mine-run" class:stilled inert={stilled}>
			{#if run.kind === MINE_KIND.attack}
				<AttacksPanel layoutControls={false} only={run.ids} />
			{:else if run.kind === MINE_KIND.action}
				<ActionsPanel layoutControls={false} only={run.ids} />
			{:else if run.kind === MINE_KIND.spell}
				<!-- on the phone Mine is the screen a fight is played on, so the slots stand over the spells -->
				{#if phone && index === firstSpellRun}<SpellSlotCells />{/if}
				<SpellsPanel {s} layoutControls={false} only={run.ids} />
			{:else if run.kind === MINE_KIND.feature}
				<FeaturesPanel layoutControls={false} only={run.ids} />
			{:else if run.kind === MINE_KIND.skill}
				<SkillsPanel {s} touchMenu only={run.ids} />
			{:else if run.kind === MINE_KIND.check || run.kind === MINE_KIND.save}
				<Abilities {s} only={{ kind: run.kind, ids: run.ids }} />
			{:else if run.kind === MINE_KIND.item}
				<InventoryPanel layoutControls={false} {phone} {column} only={run.ids} />
			{:else}
				<div class="mine-resources">
					{#each run.ids as id (id)}
						{@const r = s.resources.find((x) => x.id === id)}
						{#if r}<ResourceChip {r} row={phone} />{/if}
					{/each}
				</div>
			{/if}
		</div>
	{:else}
		{#if starter.length}
			<section class="mine-starter" aria-label={$_('combat.mine.starterTitle')}>
				<p class="mine-starter-title">{$_('combat.mine.starterTitle')}</p>
				<p class="mine-starter-names">{starterNames}</p>
				<p class="mine-empty">{$_('combat.mine.starterLater')}</p>
				<div class="mine-starter-acts">
					<button type="button" class="btn primary" onclick={() => mine.takeStarter(starter)}>
						{$_('combat.mine.starterTake')}
					</button>
					<button type="button" class="btn" onclick={mine.declineStarter}>
						{$_('combat.mine.starterDecline')}
					</button>
				</div>
			</section>
		{/if}
		<p class="mine-empty">{$_('combat.mine.empty')}</p>
	{/each}
{/if}

<style>
	.mine-run + .mine-run {
		margin-top: var(--space-2);
	}
	.mine-resources {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1-5);
	}
	/* rows meet at their rules, as every list's rows do */
	.mine-resources:has(> :global(.as-row)) {
		gap: 0;
	}
	.mine-empty {
		margin: var(--space-1) 0;
		color: var(--color-text-muted);
		font-size: var(--font-size-sm);
	}
	.mine-starter {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-2);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-md);
	}
	.mine-starter p {
		margin: 0;
	}
	.mine-starter-title {
		font-weight: 600;
	}
	.mine-starter-names {
		font-size: var(--font-size-sm);
	}
	.mine-starter-acts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.mine-arrange {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.mine-order {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--font-size-sm);
	}
	.mine-arrange-row {
		align-items: center;
		gap: var(--space-2);
		min-block-size: var(--size-8);
	}
</style>
