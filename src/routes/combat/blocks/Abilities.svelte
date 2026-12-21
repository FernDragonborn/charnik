<script lang="ts">
	// The six ability tiles (score + mod + saving throw). Tapping a tile rolls a check; tapping the
	// SAVE row rolls the save. Reads the `combat` view-model; the derived sheet comes in as a prop.
	import Icon from '#lib/components/Icon.svelte';
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { combat } from '../combat-view-model.svelte';
	import { PLAY_LAYOUT, playLayout } from '../play-layout.svelte';
	import { why, signed, ABIL } from '#lib/combat/helpers.ts';
	import { abilityCheckRoll, abilityOf, savingThrowRoll } from '#lib/combat/sheet-roll-specs.ts';
	import { sayRollName } from '#lib/combat/roll.ts';
	import { MINE_KIND } from '#lib/combat/mine.ts';
	import type { Ability } from '#lib/rules/core.ts';
	import { contextAct } from '#lib/actions/contextAct.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { rowGrid } from '#lib/actions/rowGrid.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { abilityShortLabel } from '#lib/util/format.ts';
	import MinePin from './MinePin.svelte';

	type RollKind = typeof MINE_KIND.check | typeof MINE_KIND.save;

	let {
		s,
		compact = false,
		only,
	}: {
		s: CharacterSheet;
		/** A phone's Skills tab (P4): three across, the numbers smaller, no fold — the tab is the fold. */
		compact?: boolean;
		only?: { kind: RollKind; ids: readonly string[] };
	} = $props();
	const collapsed = $derived(combat.layout.collapsed);
	const { toggle } = combat.layout;
</script>

{#snippet rollRow(ab: Ability, kind: RollKind)}
	{@const a = s.abilities[ab]}
	{@const save = kind === MINE_KIND.save}
	{@const spec = save ? savingThrowRoll(ab, s) : abilityCheckRoll(ab, s)}
	{@const label = sayRollName(spec.name, $_)}
	{@const breakdown = why(save ? a.save : a.check, $_)}
	{@const prof = save && a.saveProficient}
	<div class="row-wrap">
		<button
			type="button"
			data-row-tray
			class:combat-row={only}
			class:ability-check={!only && !save}
			class:ability-save={!only && save}
			class:prof
			use:provenance={breakdown}
			use:contextAct={{
				open: (event) =>
					combat.menus.openRowMenu(
						{
							title: label,
							why: breakdown,
							roll: (swing) => combat.rollSwung(spec.name, spec.mod, swing, spec.target),
							opensInTray: true,
							pin: combat.mine.pinFor(kind, ab),
						},
						event,
					),
				touch: true,
			}}
			onclick={(event) => combat.roll(spec.name, spec.mod, event, spec.target)}
		>
			{#if only}
				<span class="row-name">{label}</span>
				<b class="combat-row-hint">{signed(spec.mod)}</b>
			{:else if save}
				<i class="prof-dot" class:on={prof}></i>{$_('combat.section.save')}
				<b>{signed(spec.mod)}</b>
			{:else}
				<span class="ability-name"><b>{abilityShortLabel(ab, $_)}</b> · {a.score.value}</span>
				<span class="ability-mod">{signed(spec.mod)}</span>
			{/if}
		</button>
		<MinePin {kind} id={ab} name={label} />
	</div>
{/snippet}

{#if only}
	{#each only.ids as id (id)}
		{@const ab = abilityOf(id)}
		{#if ab}{@render rollRow(ab, only.kind)}{/if}
	{/each}
{:else}
	{#if !compact}<div class="sectlab">
			<button class="slabtoggle" onclick={() => toggle('abilities')}>
				<span class="chevron">
					<Icon name={collapsed.abilities ? 'chevron-right' : 'chevron-down'} size={13} />
				</span>{$_('combat.section.abilities')}
			</button><em>{$_('combat.section.abilitiesHint')}</em>
		</div>{/if}
	{#if compact || !collapsed.abilities}
		<!-- the grid is one Tab stop walked by ←/→ (the keyboard standard), and on the wide sheet a region
	     F6 reaches; in a column or a phone's tab the pane around it is already the region -->
		<div
			use:rowGrid={'.grid'}
			class:stilled={combat.dead}
			inert={combat.dead}
			data-region={playLayout.current === PLAY_LAYOUT.wide ? '' : undefined}
			role="group"
			aria-label={$_('combat.section.abilities')}
		>
			<section class="grid" class:compact>
				{#each ABIL as ab (ab)}
					<div class="ability">
						{@render rollRow(ab, MINE_KIND.check)}
						{@render rollRow(ab, MINE_KIND.save)}
					</div>
				{/each}
			</section>
		</div>
	{/if}
{/if}

<style>
	/* the hint stands whole beside the heading or not at all: what does not fit wraps below the one
	   line shown, and the clip margin is the toggle's focus ring */
	.sectlab {
		flex-wrap: wrap;
		block-size: var(--size-5);
		overflow: clip;
		overflow-clip-margin: var(--space-1);
	}
	.sectlab em {
		white-space: nowrap;
	}
	.grid {
		display: grid;
		/* six across where there is room, and as many as fit where there is not — a narrow window's
		   column is about 250px (internals/ui.md ▸ A narrow window) */
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 5rem), 1fr));
		gap: var(--space-2-5);
		margin-bottom: var(--space-4-75);
	}
	/* UBUG-18: the ability cards are panels like every other block on the sheet, so they sit on
	   --color-surface with their inner controls on --color-surface-2 (the HpPanel relationship), not
	   the other way round — the inverted pair read as a different, darker kind of block. */
	.ability {
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-md);
		padding: var(--space-3) var(--space-2);
		color: var(--color-text);
		display: block;
		width: 100%;
	}
	.ability .ability-check {
		display: block;
		width: 100%;
		text-align: center;
		background: none;
		border: 0;
		padding: 0;
		color: inherit;
		cursor: pointer;
	}
	.ability .ability-check:hover {
		filter: brightness(1.08);
	}
	.ability:hover {
		border-color: var(--color-border-strong);
		background: var(--color-surface-2);
	}
	.ability .ability-name {
		display: block;
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		letter-spacing: 0.08em;
		color: var(--color-text-muted);
		text-transform: uppercase;
	}
	.ability .ability-name b {
		color: var(--color-text);
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-sm);
	}
	.ability .ability-mod {
		display: block;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-h1);
		line-height: 1;
		margin: var(--space-1-5) 0 var(--space-2);
	}
	.ability .ability-save {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-1-5);
		width: 100%;
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		line-height: 1;
		color: var(--color-text-muted);
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius);
		padding: var(--space-1) var(--space-1-5);
		cursor: pointer;
	}
	/* under a finger the save is a whole press, not a 21px strip at the card's foot */
	@media (--finger) {
		.ability .ability-save {
			min-block-size: var(--size-8);
		}
	}
	.ability .ability-save:hover {
		border-color: var(--color-accent);
		color: var(--color-text);
	}
	.ability .ability-save b {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-xs);
		line-height: 1;
		color: var(--color-text);
	}
	.ability .ability-save.prof {
		border-color: var(--color-resource);
		color: var(--color-resource);
	}
	.ability .ability-save.prof b {
		color: var(--color-resource);
	}
	.ability .ability-save .prof-dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		border: var(--border-medium) solid var(--color-border-strong);
	}
	.ability .ability-save .prof-dot.on {
		background: var(--color-resource);
		border-color: var(--color-resource);
	}
	/* after the tiles' own rules, which it overrides */
	.grid.compact {
		grid-template-columns: repeat(3, 1fr);
		gap: var(--space-1-5);
		margin-bottom: var(--space-3);
	}
	.compact .ability {
		padding: var(--space-1-5) var(--space-1);
	}
	.compact .ability .ability-mod {
		font-size: var(--font-size-xl);
		margin: var(--space-1) 0;
	}
</style>
