<script lang="ts">
	// The Combat stat section: AC / Initiative / Speed tiles on the top row, the passive-senses row
	// beneath them, and — when the character has any — a tall Resources block filling the right column
	// (spanning both rows). Resources are just counters, so they live here in the sheet's stat grid
	// rather than a full-width bar of their own; the chips wrap to fill the block (1 or 12, it scales).
	// Reads the `combat` view-model; the derived sheet comes in as a prop.
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { abilityShortLabel } from '#lib/util/format.ts';
	import DefenseStrip, { hasDefenseChips } from '#lib/components/DefenseStrip.svelte';
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { combat } from '../combat-view-model.svelte';
	import { playLayout } from '../play-layout.svelte.ts';
	import PoolStepper from './PoolStepper.svelte';
	import {
		why,
		whyPassive,
		contributionText,
		shownTrace,
		signed,
		metres,
		range,
		rechargeLabel,
	} from '#lib/combat/helpers.ts';
	import { sayText } from '#lib/util/say.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { rowGrid } from '#lib/actions/rowGrid.ts';
	import { SOURCE_KEY } from '#lib/rules/pipeline.ts';

	let {
		s,
		tiles = true,
	}: {
		s: CharacterSheet;
		/** The AC, Initiative and Speed tiles, and the section's own fold. A narrow window's top block
		 *  carries those three numbers, so its Skills tab shows the rest of the section without them. */
		tiles?: boolean;
	} = $props();
	const passives = $derived(combat.passives);
	const collapsed = $derived(combat.layout.collapsed);
	const { toggle } = combat.layout;
	const { roll, openMenu } = combat;

	// Above this many pips a row is a wall of dots (and a garbage homebrew `max` could OOM the
	// render) — past the cap we show a numeric counter instead of pips (B10).
	const PIP_CAP = 20;

	const system = $derived(combat.character?.system);

	/** The ways of moving this character has beyond walking — said under the walking speed, in the
	 *  builder card's own words, and only the ones that are not zero. */
	const movementModes = $derived(
		[
			{ key: 'build.defenses.fly', speed: s.flySpeed },
			{ key: 'build.defenses.swim', speed: s.swimSpeed },
			{ key: 'build.defenses.climb', speed: s.climbSpeed },
		].filter((mode) => mode.speed.value > 0),
	);
</script>

{#if tiles}<div class="sectlab">
		<button class="slabtoggle" onclick={() => toggle('combat')}
			><span class="chevron"
				><Icon name={collapsed.combat ? 'chevron-right' : 'chevron-down'} size={13} /></span
			>{$_('combat.section.combat')}</button
		>
	</div>{/if}
{#if !tiles || !collapsed.combat}
	<section
		class="combat-grid"
		class:has-resources={s.resources.length}
		class:stacked={!tiles}
		data-region={tiles ? '' : undefined}
		aria-label={$_('combat.section.combat')}
	>
		{#if tiles}
			<button
				class="tile"
				use:provenance={why(s.ac, $_)}
				onclick={(e) => roll({ text: 'AC (touch)', key: 'combat.roll.acTouch' }, 0, e)}
			>
				<div class="tile-key">{$_('combat.section.armorClass')}</div>
				<div class="tile-value">{s.ac.value}</div>
				<!-- one piece per contribution, never broken inside: a source's own name carries spaces, commas
			     and plus signs ("Cloak of Protection +1"), so a run of them joined by spaces read as one -->
				<div class="tile-text">
					{#each shownTrace(s.ac) as part, index (index)}<span class="tile-part"
							>{contributionText(part, $_)}</span
						>{/each}
				</div>
			</button>
			<button
				class="tile"
				use:provenance={why(s.initiative, $_)}
				onclick={(e) =>
					roll(
						{ text: 'Initiative', key: 'combat.roll.initiative' },
						s.initiative.value,
						e,
						'initiative',
					)}
			>
				<div class="tile-key">{$_('combat.roll.initiative')}</div>
				<div class="tile-value">{signed(s.initiative.value)}</div>
				<div class="tile-text">
					{abilityShortLabel('dex', $_)} <b>{signed(s.abilities.dex.mod)}</b>
				</div>
			</button>
			<div class="tile" use:provenance={why(s.speed, $_)}>
				<div class="tile-key">{$_('combat.section.speed')}</div>
				<!-- the space goes OUTSIDE <small>: Svelte trims whitespace at an element's edges, so a leading
			     one inside it is dropped and the metric hugs the "ft" -->
				<div class="tile-value">
					{$_('units.feet', { values: { feet: s.speed.value } })}
					<small>({$_('units.metres', { values: { metres: metres(s.speed.value) } })})</small>
				</div>
				<div class="tile-text">
					{[
						$_('combat.section.baseWalk'),
						...movementModes.map((mode) => $_(mode.key, { values: { feet: mode.speed.value } })),
					].join(' · ')}
				</div>
			</div>
		{/if}
		{#if s.resources.length}
			<!-- tall Resources block (right column, spans both rows); chips wrap by size to fill it -->
			<div class="resources-block">
				<span class="bar-label eyebrow">{$_('combat.section.resources')}</span>
				<!-- each resource is a row of the grid: its name and its pips are cells on ←/→, the
				     resources one Tab stop walked by ↑/↓ (the keyboard standard) -->
				<div class="resource-chips" use:rowGrid={'.resource'}>
					{#each s.resources as r (r.id)}
						{@const spent = combat.resources.resourceSpent(r.id)}
						<!-- the chip's NAME is the "use one" action (UBUG-8): when the pool has exactly ONE
						     action-option it RUNS it (Second Wind heals, Rage enters the state — cost + turn
						     slot included, UBUG-16); with several or none it decrements the pool. The pips
						     beside it set the count manually, and they are real buttons for the same reason
						     the slot pips in the Spells panel are: a pip nested in the chip's `<button>` is
						     invalid content that the chip then swallows the tab stop of, leaving a keyboard
						     able to SPEND a use and never to restore one. -->
						<span class="resource">
							<button
								type="button"
								class="resource-use"
								use:provenance={$_('combat.resource.useOneTitle', {
									values: {
										name: r.name,
										recharge: sayText(rechargeLabel(r.recharge), $_),
										source: r.source,
									},
								})}
								onclick={() => combat.useResourceOrEnter(r.id, r.max)}>{r.name}</button
							>
							{#if Number.isFinite(r.max) && playLayout.byFinger}
								<PoolStepper
									name={r.name}
									left={r.max - spent}
									full={r.max}
									onpip={(i) => combat.resources.resourceClick(r.id, r.max, i)}
								/>
							{:else if Number.isFinite(r.max) && r.max <= PIP_CAP}
								<span class="resource-pips">
									{#each range(r.max) as i (i)}
										<button
											type="button"
											class="resource-pip"
											class:used={i >= r.max - spent}
											aria-label="{r.name} {i + 1}"
											onclick={() => combat.resources.resourceClick(r.id, r.max, i)}
										></button>
									{/each}
								</span>
								<small>{r.max - spent}/{r.max}</small>
							{:else if Number.isFinite(r.max)}
								<!-- too many to draw as pips (B10): numeric counter only -->
								<small>{r.max - spent}/{r.max}</small>
							{:else}
								<!-- an unlimited pool (`inf` max — 5e Rage at 20): count uses since recharge -->
								<small>{spent} · ∞</small>
							{/if}
						</span>
					{/each}
				</div>
			</div>
		{/if}

		<div class="senses-strip">
			<span class="bar-label eyebrow">{$_('combat.section.passiveSenses')}</span>
			{#each passives as p, i (p.key)}
				{#if i > 0}<span class="separator-dot">·</span>{/if}
				<!-- matched on the contribution's KEY, not on the English word it reads as -->
				{@const advDis = p.comp.trace.find(
					(t) => t.key === SOURCE_KEY.advantage || t.key === SOURCE_KEY.disadvantage,
				)}
				{@const isAdv = advDis?.key === SOURCE_KEY.advantage}
				<span class="ability-save" use:provenance={whyPassive(p.comp, p.key, $_)}>
					<i>{$_(`skillName.${p.key}`)}</i>{p.comp.value}{#if advDis}<span
							class="advantage-mark"
							class:disadvantage={!isAdv}
							><Icon name={isAdv ? 'chevron-up' : 'chevron-down'} size={12} /></span
						>{/if}
				</span>
			{:else}
				<span class="ability-save"><i>{$_('combat.section.nonePinned')}</i></span>
			{/each}
			<button class="edit" onclick={(e) => openMenu('pinskills', e)}
				><Icon name="pencil" size={13} /> {$_('combat.section.pinSkills')}</button
			>
		</div>

		{#if system && hasDefenseChips(s)}
			<div class="senses-strip sensitivities-strip">
				<span class="bar-label eyebrow">{$_('combat.section.sensitivities')}</span>
				<DefenseStrip sheet={s} graph={combat.graph} {system} showArmorClass={false} />
			</div>
		{/if}
	</section>
{/if}

<style>
	.combat-grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--space-3);
		margin-bottom: var(--space-4-75);
		align-items: stretch;
	}
	/* passive-senses + defenses rows span the full stat width */
	/* without the three tiles the section is a column's own: one block under another */
	.combat-grid.stacked,
	.combat-grid.stacked.has-resources {
		grid-template-columns: minmax(0, 1fr);
	}
	.combat-grid.stacked.has-resources .resources-block {
		grid-column: auto;
		grid-row: auto;
	}
	.combat-grid .senses-strip {
		grid-column: 1 / -1;
	}
	/* with resources: a 4th column holds the tall Resources block (both rows); the senses row then
	   spans only the three stat columns, leaving the block beside it */
	.combat-grid.has-resources {
		grid-template-columns: repeat(3, 1fr) minmax(150px, 0.85fr);
	}
	.combat-grid.has-resources .resources-block {
		grid-column: 4;
		grid-row: 1 / 3;
	}
	.combat-grid.has-resources .senses-strip {
		grid-column: 1 / 4;
	}
	.combat-grid.has-resources .sensitivities-strip {
		grid-column: 1 / -1;
	}
	/* Three stat columns plus the 150px resources block need ~440px before anything can shrink, so
	   below that the grid halves and the resources block takes a row of its own instead of a fourth
	   column. Same 640px as the sibling blocks (Abilities, Hero), so the combat view steps down at one
	   width rather than three. */
	@media (max-width: 640px) {
		.combat-grid,
		.combat-grid.has-resources {
			grid-template-columns: repeat(2, 1fr);
		}
		.combat-grid.has-resources .resources-block,
		.combat-grid.has-resources .senses-strip {
			grid-column: 1 / -1;
			grid-row: auto;
		}
	}

	.tile {
		/* a <button> centres its content vertically whatever its display is, so the tiles with less text
		   than their neighbours (Initiative, one line) floated 8px below the ones with more (AC, two).
		   An explicit flex column replaces the UA's centring with our own alignment, and the plain-div
		   tile lays out the same way, so the row reads off one top edge. */
		display: flex;
		flex-direction: column;
		align-items: stretch;
		justify-content: flex-start;
		text-align: start;
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-lg);
		padding: var(--space-3) 15px;
		color: var(--color-text);
	}
	button.tile {
		cursor: pointer;
	}
	/* only the clickable tiles (AC / Init) light up; the Speed tile is a plain div */
	button.tile:hover {
		border-color: var(--color-accent);
		background: var(--color-surface-2);
	}
	.tile .tile-key {
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		letter-spacing: var(--tracking-label);
		text-transform: uppercase;
		color: var(--color-accent-bright);
	}
	.tile .tile-value {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-h3);
		line-height: 1.05;
		margin-top: var(--space-1);
	}
	.tile .tile-value small {
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
		font-weight: 500;
	}
	.tile .tile-text {
		display: flex;
		flex-wrap: wrap;
		column-gap: var(--space-2-5);
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
		margin-top: var(--space-1-5);
	}
	.tile-part {
		white-space: nowrap;
	}
	.tile .tile-text b {
		color: var(--color-resource);
	}

	/* the tall Resources block: label on top, chips wrapping below to fill the column */
	.resources-block {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-lg);
		padding: var(--space-3) var(--space-3-5);
	}
	.resource-chips {
		display: flex;
		flex-wrap: wrap;
		align-content: flex-start;
		gap: var(--space-1-5);
	}
	/* the chip's NAME is the "use one" button (UBUG-8) and fills it, so the chip still reads as one
	   clickable thing and highlights on hover */
	.resource-chips .resource {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1-5);
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-xs);
		color: var(--color-text);
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-full);
		padding: var(--space-1) var(--space-2-5);
	}
	.resource-chips .resource-use {
		padding: 0;
		border: 0;
		background: transparent;
		font: inherit;
		color: inherit;
		cursor: pointer;
	}
	.resource-chips .resource small {
		font-family: var(--font-mono);
		color: var(--color-text-muted);
	}
	.resource-chips .resource:hover {
		background: var(--color-border);
	}
	.resource-pips {
		display: inline-flex;
		gap: var(--space-1);
	}
	.resource-pip {
		display: inline-block;
		position: relative;
		width: var(--size-3);
		height: var(--size-3);
		padding: 0;
		border: var(--border-thin) solid var(--color-resource);
		border-radius: 50%;
		background: var(--color-resource);
		cursor: pointer;
	}
	/* a 12px dot is below any reasonable pointer target; the inset grows the hit area without moving
	   what is drawn (ui.md ▸ Every interactive element says so) */
	.resource-pip::before {
		content: '';
		position: absolute;
		inset: -3px;
	}
	.resource-pip.used {
		background: transparent;
		border-color: var(--color-border-strong);
	}

	.senses-strip {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-3-5);
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-md);
		padding: var(--space-2-5) var(--space-4);
	}
	/* mono/uppercase/tracking/muted come from the shared .eyebrow primitive; keep only the micro size */
	.senses-strip .bar-label {
		font-size: var(--font-size-micro);
	}
	.senses-strip .ability-save {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-md);
	}
	.senses-strip .ability-save i {
		font-style: normal;
		font-family: var(--font-body);
		font-weight: 400;
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
		margin-inline-end: var(--space-1-5);
	}
	.senses-strip .separator-dot {
		color: var(--color-text-muted);
	}
	/* a passive is ±5 under advantage/disadvantage (RAW) — mark it so a low number reads as
	   "reduced by a debuff", not a bug. The chevron is green up for advantage, red down for disadvantage. */
	.senses-strip .advantage-mark {
		font-size: var(--font-size-xs);
		margin-inline-start: var(--space-1);
		/* muted toward the surface so the arrow recedes (darker on dark, lighter on light) — a hint,
		   not an attention-grabber; the direction still reads adv/dis, tooltip has the detail */
		color: color-mix(in srgb, var(--color-good) 45%, var(--color-surface));
	}
	.senses-strip .advantage-mark.disadvantage {
		color: color-mix(in srgb, var(--color-danger) 45%, var(--color-surface));
	}
	.senses-strip .edit {
		margin-inline-start: auto;
		font-family: var(--font-body);
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
		background: transparent;
		border: var(--border-thin) solid transparent;
		border-radius: var(--radius-sm);
		padding: var(--space-1) var(--space-2);
		cursor: pointer;
		align-self: center;
	}
	.senses-strip .edit:hover {
		color: var(--color-text);
		border-color: var(--color-border-strong);
		background: var(--color-surface-2);
	}
	/* the box `DefenseStrip` measures its one-group-per-line rule against; below that width the heading
	   takes a line of its own, so the label column starts at the box's edge rather than after it */
	.sensitivities-strip {
		container-type: inline-size;
	}
	@media (max-width: 640px) {
		.sensitivities-strip {
			flex-direction: column;
			align-items: stretch;
			gap: var(--space-2);
		}
	}
</style>
