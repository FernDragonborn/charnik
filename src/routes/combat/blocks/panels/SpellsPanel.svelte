<script lang="ts">
	import { contextAct } from '#lib/actions/contextAct.ts';
	import { articleHref, type RollSwing } from '#lib/combat/row-menu.ts';
	// Spells panel body: per-class cast line (save DC / attack), an armor-block warning, then spell
	// groups with slot pips and rows (prepare toggle, pin, ritual-cast badge; the name reads, the button beside it casts).
	import Icon from '#lib/components/Icon.svelte';
	import DiceIcon from '#lib/components/DiceIcon.svelte';
	import SlotPips from '#lib/components/SlotPips.svelte';
	import SpellSlotCells from './SpellSlotCells.svelte';
	import { formatDamageParts } from '#lib/combat/damage-parts.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { abilityShortLabel } from '#lib/util/format.ts';
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { casterForSpell, type SpellcastingClass } from '#lib/character/spellcasting.ts';
	import { PACT_SLOT_KEY } from '#lib/rules/spellcasting.ts';
	import { combat } from '../../combat-view-model.svelte';
	import { why, signed } from '#lib/combat/helpers.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { ISSUE_KEY } from '#lib/effects/token-parser.ts';
	import { spellcastingBlock } from '#lib/play/cast.ts';
	import { atHand, type SpellGroup } from '#lib/combat/spells.ts';
	import { sayText } from '#lib/util/say.ts';
	import { playLayout } from '../../play-layout.svelte.ts';
	import SpellSheet from './SpellSheet.svelte';
	import PoolStepper from '../PoolStepper.svelte';

	let {
		s,
		compact = false,
		layoutControls = true,
		only,
	}: {
		s: CharacterSheet;
		compact?: boolean;
		layoutControls?: boolean;
		/** Mine's spells, in Mine's order: those rows alone, with no list around them. */
		only?: readonly string[];
	} = $props();
	const pinned = $derived(combat.pinned);
	/** Choosing what is prepared, behind the panel's own button: at play a row's mark only says what is
	 *  prepared, so a hand on the list does not change it. Leaving the panel ends it. */
	const isPreparing = $derived(!only && combat.casting.isPreparing);
	$effect(() => {
		if (only) return;
		return () => (combat.casting.isPreparing = false);
	});
	/** The one group a Mine run draws, its rows in Mine's order. */
	const MINE_ONLY = 'mine';
	const spellGroups = $derived(combat.spellGroups);
	const allRows = $derived(spellGroups.flatMap((group) => group.rows));
	const listed = $derived(
		isPreparing
			? spellGroups
			: spellGroups.map((group) => ({
					...group,
					rows: group.rows.filter((row) => atHand(row, allRows, pinned)),
				})),
	);
	const groups = $derived(
		only
			? [
					{
						key: MINE_ONLY,
						label: '',
						slots: null,
						rows: only.flatMap((ref) => allRows.find((row) => row.ref === ref) ?? []),
					} satisfies SpellGroup,
				]
			: compact
				? listed.filter((group) => group.key !== PACT_SLOT_KEY)
				: listed,
	);
	const castingBlock = $derived(spellcastingBlock(s));
	const blockedReason = $derived(castingBlock ? sayText(castingBlock, $_) : '');
	/** Why each row would decline a cast. The row carries its own reason. */
	const refusals = $derived(
		new Map(groups.flatMap((g) => g.rows).map((r) => [r, combat.slotRefusal(r)] as const)),
	);
	const unprepared = $derived(
		[...refusals.values()].find((refusal) => refusal?.key === 'combat.notice.bookSpellUnprepared'),
	);
	const featSpellGaps = $derived(
		s.deriveIssues.filter((issue) => issue.key === ISSUE_KEY.featSpellOwnershipMissing),
	);
	const { cast, togglePrepared } = combat;
	const { slotClick } = combat.resources;

	type Row = (typeof combat.spellGroups)[number]['rows'][number];
	/** The row's dice with their type in the reader's word. A cell the parse could not read whole is
	 *  shown as its author wrote it. */
	const written = (r: Row): string =>
		r.damageParts.length && r.damageParts.every((part) => !part.issues?.length)
			? formatDamageParts(r.damageParts, $_)
			: r.summary;
	/** What a spell row says of itself: the dice a cast rolls; failing that, what its own tokens say
	 *  it does; failing that, the one word left for a spell whose row states neither. */
	const says = (r: Row): string => {
		const slot = combat.casting.liftedSlot(r);
		if (slot !== undefined && r.summary) return combat.casting.castReading(r, slot, $_);
		return written(r) || combat.casting.caption(r, $_) || $_('combat.spells.utility');
	};
	/** The row's text with where its dice come from, when a pact slot lifted them above the row's own. */
	const saysWhere = (r: Row): string => {
		const slot = combat.casting.liftedSlot(r);
		return slot !== undefined && r.summary
			? $_('roller.note.upcastPreview', { values: { slot, preview: says(r) } })
			: says(r);
	};
	const prepLabel = (state: Row['prepState']): string =>
		$_(
			state === 'always'
				? 'combat.spells.alwaysPrepared'
				: state
					? 'combat.spells.prepared'
					: 'combat.spells.notPrepared',
		);
	/** What stands on the cast's button beside its glyph: the number the roll or the save turns on and,
	 *  for a save, its ability's short name. No words, so no language makes the row wider. */
	const castMark = (r: Row): { ability: string; number: string; why: string } => {
		const caster = casterForSpell(s, r.ref);
		if (caster && r.resolution === 'hit')
			return {
				ability: '',
				number: signed(caster.attack.value),
				why: why(caster.attack, $_),
			};
		if (caster && r.resolutionAbility)
			return {
				ability: abilityShortLabel(r.resolutionAbility, $_),
				number: String(caster.saveDC.value),
				why: why(caster.saveDC, $_),
			};
		return { ability: '', number: '', why: '' };
	};
	/** The spell being read: its name opens its text, and the button beside it casts. */
	let reading = $state<{ spell: Row; anchor: HTMLElement } | null>(null);
	function read(spell: Row, event: MouseEvent): void {
		if (event.currentTarget instanceof HTMLElement)
			reading = { spell, anchor: event.currentTarget };
	}
	function castRead(event: MouseEvent): void {
		if (!reading || blockedReason || refusals.get(reading.spell)) return;
		const { spell, anchor } = reading;
		reading = null;
		cast(spell, event, { anchor });
	}
	const resolutionLabel = (r: Row): string =>
		r.resolutionLabelKey
			? $_(
					r.resolutionLabelKey,
					r.resolutionAbility
						? { values: { ability: abilityShortLabel(r.resolutionAbility, $_) } }
						: {},
				)
			: '';

	/** A spell cast as a bonus action or a reaction says so; an action is the default and says nothing. */
	const castTime = (r: Row) =>
		r.castTimeIcon
			? $_(r.castTimeIcon === 'react' ? 'combat.spells.reaction' : 'combat.spells.bonusAction')
			: '';

	const groupName = (g: (typeof groups)[number]) =>
		g.labelKey
			? $_(g.labelKey, { default: g.label, ...(g.labelValues ? { values: g.labelValues } : {}) })
			: g.label;

	function spellMenu(r: Row, event: Event): void {
		const anchor = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined;
		const caster = casterForSpell(s, r.ref);
		const parts = [
			saysWhere(r),
			castTime(r),
			resolutionLabel(r),
			...(caster
				? [
						caster.className,
						`${$_('combat.spells.saveDc')} ${caster.saveDC.value} · ${why(caster.saveDC, $_)}`,
						`${$_('combat.spells.attackBonus')} ${signed(caster.attack.value)} · ${why(caster.attack, $_)}`,
					]
				: []),
		].filter(Boolean);
		combat.menus.openRowMenu(
			{
				title: r.name,
				why: parts.join('\n'),
				...(r.resolution === 'hit'
					? {
							roll: (swing: RollSwing, choice: MouseEvent) =>
								cast(r, choice, { swing, ...(anchor ? { anchor } : {}) }),
						}
					: {}),
				pin: { on: !!pinned[r.ref], toggle: () => combat.togglePin(r.ref) },
				opensInTray: r.resolution === 'hit' || r.damageParts.length > 0,
				compendium: articleHref(r.ref),
				// the way to a higher slot or a pool where the row's ⇡ cannot be seen: under a finger
				// there is no hover to show it, and a keyboard reaches the menu from the row
				acts:
					r.level > 0 && combat.hasCastChoice(r)
						? [
								{
									label: $_('combat.spells.castUpcast'),
									run: (e) => combat.openUpcast(r, e, undefined, anchor),
								},
							]
						: [],
			},
			event,
		);
	}
</script>

{#snippet castingNumbers(caster: SpellcastingClass)}
	{$_('combat.spells.saveDc')}
	<b use:provenance={why(caster.saveDC, $_)}>{caster.saveDC.value}</b>
	· {$_('combat.spells.attackBonus')}
	<b use:provenance={why(caster.attack, $_)}>{signed(caster.attack.value)}</b>
{/snippet}

{#if s.spellcasting.classes.length}
	{@const multi = s.spellcasting.classes.length > 1}
	{#if !only}
		{#if compact && blockedReason}
			<div class="armor-block" role="status">
				<Icon name="triangle-alert" size={13} />{blockedReason}
			</div>
		{:else if unprepared}
			<div class="armor-block" role="status">
				<Icon name="triangle-alert" size={13} />{sayText(unprepared, $_)}
			</div>
		{/if}
		<div class="cast-line">
			{#each s.spellcasting.classes as sc, i (sc.classEffectiveId)}
				{#if compact}
					<div class="spell-caster-tag">
						<b class="cast-class">{sc.className}</b>
						<span>{@render castingNumbers(sc)}</span>
					</div>
				{:else}
					{#if i > 0}<span class="cast-separator">&nbsp;·&nbsp;</span>{/if}
					{#if multi}<b class="cast-class">{sc.className}</b>{/if}{@render castingNumbers(sc)}
				{/if}
			{/each}
			{#if !compact && !multi}
				{$_('combat.spells.everySpell')}{/if}
		</div>
		{#if !compact && combat.armorBlock}
			<!-- the `title` stays the rules note verbatim: it is the same sentence Content health shows for
		     this block, and that copy is its own i18n domain (docs/internals/ui.md ▸ Error copy) -->
			<div
				class="armor-block"
				use:provenance={$_('combat.spells.armorBlockNote', {
					values: { category: $_(`armorCategory.${combat.armorBlock.category}`) },
				})}
			>
				<Icon name="triangle-alert" size={13} />
				{$_('combat.spells.castingBlocked', { values: { armor: combat.armorBlock.source } })}
			</div>
		{/if}
		{#if !compact && combat.formBlock}
			<!-- the same kind of rule-based block, for the same reason: the player sees WHY before they try -->
			<div class="armor-block" use:provenance={$_('combat.spells.formBlockNote')}>
				<Icon name="triangle-alert" size={13} />
				{$_('combat.spells.formBlocked', { values: { form: combat.formBlock.source } })}
			</div>
		{/if}
		{#if compact}<SpellSlotCells />{/if}
	{/if}
	<div
		class="spell-rows"
		class:preparing={isPreparing}
		class:casting-blocked={compact && !!blockedReason}
	>
		{#each only ? [] : featSpellGaps as gap, index (index)}
			<div class="armor-block">
				<Icon name="triangle-alert" size={13} />
				{sayText(gap, $_)}
			</div>
		{/each}
		{#each compact || only ? [] : s.facts.spellcastingBlocks as block, index (index)}
			<div class="armor-block" use:provenance={$_('combat.spells.stateBlockNote')}>
				<Icon name="triangle-alert" size={13} />
				{$_('combat.spells.stateBlocked', { values: { source: block.source } })}
			</div>
		{/each}
		{#each groups as g (g.key)}
			<div class="spgroup" hidden={!g.rows.length && !g.slots}>
				<div class="spell-category eyebrow" class:star={g.key === 'pinned'} hidden={!!only}>
					{groupName(g)}
					{#if !compact && g.slots && playLayout.fingerScreen}{@const sl = g.slots}<PoolStepper
							name={groupName(g)}
							left={sl.full - sl.spent}
							full={sl.full}
							restorable
							onpip={(i) => slotClick(g.key, sl.full, sl.spent, i)}
						/>{:else if !compact && g.slots}{@const sl = g.slots}<SlotPips
							full={sl.full}
							spent={sl.spent}
							title={$_('combat.spells.slotPip')}
							onpick={(i) => slotClick(g.key, sl.full, sl.spent, i)}
						/>{/if}
				</div>
				{#each g.rows as r (g.key + r.id)}
					<!-- the row is a DIV and each control on it is a real `<button>`: they used to be spans and
					     `<i>`s inside one row-button, which is invalid nested interactive content and the reason
					     Tab went row, row, out — prepare, pin, ritual cast and the cast-time note were
					     reachable by mouse only, and ritual casting by nothing else anywhere in the app. The
					     NAME reads the spell, over the whole row; the button at its end casts it. -->
					{@const refusal = refusals.get(r)}
					<div
						class="spell-row"
						data-ref={r.ref}
						class:unpayable={!!refusal}
						use:contextAct={{ open: (e) => spellMenu(r, e), touch: !layoutControls }}
					>
						<span class="row-name">
							<span
								class="prep"
								class:on={r.prepState === 'on'}
								class:always={r.prepState === 'always'}
								class:pickable={isPreparing}
								role="img"
								aria-label={prepLabel(r.prepState)}
								use:provenance={prepLabel(r.prepState)}
							>
								{#if isPreparing && r.prepState}<Icon name="check" size={12} />{/if}
							</span>
							{#if isPreparing}
								<button
									class="name-press"
									aria-pressed={!!r.prepState}
									aria-disabled={r.level === 0 || r.prepState === 'always'}
									onclick={() => togglePrepared(r)}
								>
									<span class="name-main">{r.name}</span>
								</button>
							{:else}
								<button
									class="name-press"
									aria-haspopup="dialog"
									aria-expanded={reading?.spell.ref === r.ref}
									onclick={(e) => read(r, e)}
								>
									<span class="name-main">{r.name}</span>
								</button>
							{/if}
							<!-- a pinned spell keeps its star outside Arrange, so one press unpins it (P23) -->
							{#if layoutControls || pinned[r.ref]}
								<button
									class="pin-star"
									class:on={pinned[r.ref]}
									use:provenance={$_('combat.spells.pinToTop')}
									aria-label={$_('combat.spells.pinToTop')}
									aria-pressed={!!pinned[r.ref]}
									onclick={() => combat.togglePin(r.ref)}
								>
									<Icon name="star" size={13} fill={pinned[r.ref] ? 'currentColor' : 'none'} />
								</button>
							{/if}
							{#each combat.ownUses(r) as own (own.pool.id)}
								<!-- the spell's own uses, before any slot: a cast spends one of these first -->
								<span
									class="own-uses"
									class:spent={own.left <= 0}
									use:provenance={$_(
										own.left > 0 ? 'combat.spells.ownUses' : 'combat.spells.ownUsesSpent',
										{ values: { resource: own.pool.name, left: own.left, max: own.pool.max } },
									)}
								>
									{own.left}/{own.pool.max}
								</span>
							{/each}
							{#if r.ritualCast && !isPreparing}
								<!-- ritual cast: no spell slot (A17). Offered when the class this spell is cast as
								     may cast it as a ritual as things stand. The name casts normally. -->
								<button
									class="ritual-cast"
									aria-label={$_('combat.spells.castRitualName', { values: { name: r.name } })}
									aria-disabled={!!blockedReason}
									use:provenance={blockedReason || $_('combat.spells.castRitual')}
									onclick={(e) => cast(r, e, { ritual: true })}
								>
									R
								</button>
							{/if}
						</span>
						<!-- a `title` for the one thing rule 3 leaves it: the cell's own text, where the
						     column cuts it short (Haste says three things) -->
						<span class="spell-summary" title={saysWhere(r)}>{says(r)}</span>
						{#if !isPreparing}
							{@const said = castMark(r)}
							<button
								class="cast-press {r.resolution}"
								data-row-tray
								aria-label={[
									$_('combat.spells.castName', { values: { name: r.name } }),
									resolutionLabel(r),
									said.number,
								]
									.filter(Boolean)
									.join(' · ')}
								aria-disabled={!!blockedReason || !!refusal}
								use:provenance={blockedReason ||
									(refusal
										? sayText(refusal, $_)
										: [resolutionLabel(r), said.why].filter(Boolean).join('\n'))}
								onclick={(e) => cast(r, e)}
							>
								{#if r.resolution === 'hit'}<DiceIcon size={14} />{:else}<Icon
										name="sparkles"
										size={14}
									/>{/if}{#if said.ability}<span>{said.ability}</span>{/if}{#if said.number}<b>
										{said.number}
									</b>{/if}
							</button>
						{:else}<span></span>{/if}
						<span class="spell-level">
							<!-- the casting time is a mark, not a press: it is said on hover and in the row's menu,
							     and a 12px target beside the cast is too small for a finger -->{#if r.castTimeIcon}<span
									class="cast-icon"
									role="img"
									use:provenance={castTime(r)}
									aria-label={castTime(r)}
								>
									<Icon name={r.castTimeIcon === 'react' ? 'corner-down-left' : 'zap'} size={12} />
								</span>{/if}{#if r.level > 0 && combat.hasCastChoice(r)}<!-- cast-SOURCE picker: more than one way to pay — a higher slot (item 1) or a pool instead of a slot (FEAT-FREE-CAST) --><button
									class="upcast-btn"
									aria-label={$_('combat.spells.castUpcast')}
									use:provenance={[$_('combat.spells.castUpcast'), combat.upcastLadder(r, $_)]
										.filter(Boolean)
										.join('\n')}
									onclick={(e) => combat.openUpcast(r, e)}
								>
									<Icon name="arrow-up" size={12} />
								</button>{/if}<span class="level-word">
								{$_(r.levelTagKey, {
									...(r.levelTagValues ? { values: r.levelTagValues } : {}),
								})}
							</span>
						</span>
					</div>
				{/each}
			</div>
		{/each}
	</div>
{/if}

{#if reading}
	{@const refusal = refusals.get(reading.spell)}
	<SpellSheet
		spell={reading.spell}
		anchor={reading.anchor}
		refusal={blockedReason || (refusal ? sayText(refusal, $_) : '')}
		onclose={() => (reading = null)}
		oncast={castRead}
	/>
{/if}

<style>
	/* the spell's own uses: the resource's colour, so it reads as the resource chip it is */
	.own-uses {
		flex: none;
		padding: 0 var(--space-1-5);
		border: var(--border-thin) solid var(--color-resource-line);
		border-radius: var(--radius-full);
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		color: var(--color-resource);
	}
	.own-uses.spent {
		border-color: var(--color-border);
		color: var(--color-text-muted);
	}
	.cast-line {
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
		margin: -2px 0 var(--space-2);
	}
	.cast-line b {
		color: var(--color-resource);
		font-family: var(--font-display);
		font-weight: 700;
	}
	.cast-line b.cast-class {
		margin-inline-end: var(--space-1);
		color: var(--color-accent-bright);
	}
	.cast-separator {
		color: var(--color-text-muted);
	}
	.spell-caster-tag {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1);
		padding: var(--space-1) var(--space-2);
		border: thin solid var(--color-border);
		border-radius: var(--radius-sm);
		margin-block-end: var(--space-1);
	}
	.casting-blocked .spell-row,
	.spell-row.unpayable {
		opacity: 0.6;
	}
	.spell-rows {
		margin-top: var(--space-0-5);
		container-type: inline-size;
	}
	/* mono/uppercase/tracking/muted come from the shared .eyebrow primitive; keep layout + micro size */
	.spell-category {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--font-size-micro);
		padding: var(--space-2-5) 0 var(--space-1);
		break-inside: avoid;
	}
	.spell-category.star {
		color: var(--color-accent-bright);
	}
	.spell-row {
		position: relative;
		display: grid;
		/* fixed columns so effect/tag/timing line up across rows even when a row has no
		   resolution pill (its cell stays empty but keeps its width). Each row is its OWN grid, so a
		   track that sized to content would line up with nothing — hence the pixels.
		   The level track holds a WORD, not a number ("cantrip", «замовляння»), and 46px fit the
		   English one only, as the damage track holds «1d10 некротична»; the name track is the 1fr and gives the difference up without noticing. */
		grid-template-columns: minmax(0, 1fr) 96px 80px 62px;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-1-5) var(--space-1-5);
		border-top: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius);
		break-inside: avoid;
		width: 100%;
		color: var(--color-text);
	}
	.spgroup:first-child .spell-category {
		padding-top: var(--space-0-5);
	}
	.spell-row:hover {
		background: var(--color-surface-2);
	}
	.spell-row .row-name {
		min-width: 0;
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-sm);
	}
	/* It takes its CONTENT's width and no more: the pin star sits immediately after the name (ui.md §11
	   — a row's own state hugs the name it belongs to), and a button that stretched pushed the star to
	   the far side of the cell. */
	.spell-row .name-press {
		min-width: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: start;
		cursor: pointer;
	}
	/* …and its press covers the whole row: an overlay the name owns, painted UNDER the row's other
	   buttons (they carry `z-index: 1`), so cast, prepare, pin, ritual and upcast keep their own. */
	.spell-row .name-press::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: 0;
	}
	.spell-row .cast-press,
	.spell-row .pin-star,
	.spell-row .ritual-cast,
	.spell-row .spell-level .cast-icon,
	.spell-row .own-uses,
	.spell-row .spell-level .upcast-btn {
		position: relative;
		z-index: 1;
	}
	.spell-row .row-name .name-main {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.spell-row .pin-star {
		flex: none;
	}
	.spell-row .spell-summary {
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		font-weight: 600;
		white-space: nowrap;
		text-align: end;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	/* the one filled thing on the row, so it is what looks pressed: the colour is how the spell
	   resolves, the glyph a die where the caster rolls */
	.cast-press {
		--cast: var(--color-text);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-1);
		min-height: var(--size-7);
		padding: 0 var(--space-1);
		border: var(--border-thin) solid color-mix(in srgb, var(--cast) 60%, transparent);
		border-radius: var(--radius);
		background: color-mix(in srgb, var(--cast) 14%, transparent);
		color: var(--cast);
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-xs);
		white-space: nowrap;
		cursor: pointer;
	}
	.cast-press.hit {
		--cast: var(--color-resource);
	}
	.cast-press.save {
		--cast: var(--color-accent-bright);
	}
	.cast-press.auto,
	.cast-press.temp {
		--cast: var(--color-good);
	}
	.cast-press:hover {
		background: color-mix(in srgb, var(--cast) 26%, transparent);
	}
	.spell-row .spell-level {
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
		text-align: end;
		white-space: nowrap;
	}
	.spell-row .spell-level .cast-icon {
		margin-inline-end: var(--space-1-5);
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--color-accent-bright);
		cursor: help;
	}
	/* cast-source affordance (⇡): opens the picker that asks what pays for this cast — a higher slot,
	   or a pool instead of one. Dim until the row is hovered/focused so it doesn't clutter, then reads
	   as clickable (interactive-affordance invariant). */
	.spell-row .spell-level .upcast-btn {
		display: inline-block;
		margin-inline-end: var(--space-1);
		padding: 0 var(--space-1);
		border: 0;
		border-radius: var(--radius-xs);
		background: transparent;
		color: var(--color-resource);
		opacity: 0;
		cursor: pointer;
		transition: opacity 0.12s;
	}
	/* it is invisible until the row is hovered, so a keyboard that lands on it must bring it back —
	   otherwise Tab stops on something nobody can see */
	.spell-row .spell-level .upcast-btn:focus-visible {
		opacity: 1;
	}
	.spell-row:hover .spell-level .upcast-btn,
	.spell-row:focus-within .spell-level .upcast-btn {
		opacity: 0.85;
	}
	.spell-row .spell-level .upcast-btn:hover {
		opacity: 1;
		background: var(--color-resource-soft);
	}
	/* no hover under a finger, so the ⇡ would stand invisible and still take taps: its picker is in
	   the row's menu there */
	@media (--finger) {
		.spell-row .spell-level .upcast-btn {
			display: none;
		}
	}
	.prep {
		position: relative;
		display: inline-block;
		width: 8px;
		height: 8px;
		padding: 0;
		border-radius: 50%;
		border: var(--border-medium) solid var(--color-border-strong);
		background: transparent;
		margin-inline-end: var(--space-2);
		vertical-align: middle;
		flex: none;
	}
	/* choosing: the mark is drawn at a size that reads as something to tick, and the row takes the press */
	.prep.pickable {
		display: inline-grid;
		place-items: center;
		width: var(--size-5);
		height: var(--size-5);
		color: var(--color-bg);
	}
	.prep.on,
	.prep.always {
		background: var(--color-resource);
		border-color: var(--color-resource);
	}
	.pin-star {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: var(--size-4-5);
		height: var(--size-4-5);
		background: transparent;
		border: 0;
		color: var(--color-border-strong);
		margin-inline-start: var(--space-1);
		cursor: pointer;
		font-size: var(--font-size-xs);
		line-height: 1;
		border-radius: 50%;
	}
	/* big invisible click target so the star is easy to hit (same trick as the prep dot) */
	.pin-star::before {
		content: '';
		position: absolute;
		inset: calc(-1 * var(--space-1-5));
		border-radius: 50%;
	}
	@media (--finger) {
		.pin-star::before {
			inset-block: calc((var(--size-4-5) - var(--size-touch)) / 2);
		}
	}
	/* hover = a FILLED disc behind the star (bg + halo of the same colour, so it's a solid circle, not
	   a donut). The icon itself never changes colour — a pinned (filled) star stays gold, an unpinned one stays
	   dim — only the disc appears behind it. */
	.pin-star:hover {
		background: var(--color-border);
		box-shadow: 0 0 0 2px var(--color-border);
	}
	.pin-star.on {
		color: var(--color-accent-bright);
	}
	/* B9: worn non-proficient armor blocks spellcasting (RAW rule-block) */
	.armor-block {
		margin: var(--space-1) 0 var(--space-1-5);
		padding: var(--space-1) var(--space-2);
		border: var(--border-thin) solid var(--color-danger);
		border-radius: var(--radius-xs);
		color: var(--color-danger);
		font-size: 0.85em;
	}
	/* ritual-cast badge — only on ritual-tagged spells; casts with no slot */
	.ritual-cast {
		flex: none;
		background: transparent;
		margin-inline-start: var(--space-1-5);
		padding: 0 var(--space-1);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-xs);
		color: var(--color-text-muted);
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		line-height: 15px;
		cursor: pointer;
	}
	.ritual-cast:hover {
		color: var(--color-accent-bright);
		border-color: var(--color-accent-bright);
	}
	/* last, so it wins over the rows' own tracks above: a column of a narrow window (internals/ui.md ▸ A narrow window) is about 250px, where the
	   three fixed tracks leave the name nothing: the row takes two lines there — the name and how it
	   is cast on top, what it rolls and how it resolves under it */
	@container (max-width: 430px) {
		.spell-row {
			grid-template-columns: minmax(0, 1fr) auto 80px;
			row-gap: var(--space-0);
		}
		.spell-row .row-name {
			grid-column: 1 / 3;
		}
		.spell-row .spell-level {
			grid-column: 2;
			grid-row: 2;
		}
		/* under the name, where the eye already is, rather than pushed to the far edge with the left
		   half of the line empty (PHONE-ROWS); indented as the name is, past the prepared dot (its
		   width and margin, each a --space-2) and the name cell's gap */
		.spell-row .spell-summary {
			grid-column: 1;
			grid-row: 2;
			text-align: start;
			padding-inline-start: calc(2 * var(--space-2) + var(--space-1-5));
		}
		.preparing .spell-row .spell-summary {
			padding-inline-start: calc(var(--size-5) + var(--space-2) + var(--space-1-5));
		}
		.cast-press {
			grid-column: 3;
			grid-row: 1 / 3;
			min-height: var(--size-9);
		}
	}
	/* narrower still the dice need the room: the level is the group's heading, and the casting-time mark
	   stays */
	@container (max-width: 300px) {
		.level-word {
			display: none;
		}
	}
</style>
