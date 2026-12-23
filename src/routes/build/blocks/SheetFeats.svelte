<script lang="ts">
	// Every improvement this character owes: a feat the species grants by choice, the background's
	// origin feat, then one slot per ASI/feat level. A character built straight to level 12 owes four
	// of these, so each is its own row — an unfilled one reads crimson and is a click into the
	// inspector, never a silent gap.
	import SectionRules from './SectionRules.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { abilityShortLabel } from '#lib/util/format.ts';
	import { build, rowName, ASI } from '../build-view-model.svelte';
	import { rowText } from '../rows';
	import { SPECIES_SLOT_KEY } from '../draft';
	import { ABILITIES } from '#lib/character/schema.ts';
	const b = build;

	/** What a filled slot did, in one line — an ASI names the abilities it raised. */
	function asiSummary(key: string): string {
		const boost = b.feats.asiBoostFor(key);
		const parts = ABILITIES.filter((a) => boost[a]).map(
			(a) => `${abilityShortLabel(a, $_)} +${boost[a]}`,
		);
		return parts.length ? parts.join(' · ') : $_('build.feats.asiNothing');
	}
</script>

<div class="card">
	<div class="card-head">
		<span class="eyebrow">{$_('build.feats.title')}</span>
		<SectionRules section="feats" />
		<span class="spacer"></span>
		<!-- a count of no slots says nothing beside an origin feat that is granted, not chosen -->
		{#if b.feats.choiceKeys.length}
			<span class="trail" class:open={b.feats.filledSlots < b.feats.choiceKeys.length}>
				{$_('build.feats.slotsFilled', {
					values: { filled: b.feats.filledSlots, total: b.feats.choiceKeys.length },
				})}
			</span>
		{/if}
	</div>

	{#if !b.classRows.primaryClassId && !b.feats.speciesGrantsFeat}
		<p class="subtext">{$_('build.feats.needClass')}</p>
	{:else}
		<div class="slots">
			{#if b.feats.speciesGrantsFeat}
				<!-- the species' grant is a CHOICE, so it is a slot like the levels' — what differs is the
				     badge, because it was granted by who you are rather than by a level you reached. -->
				{@const chosen = b.draft.slotFeats[SPECIES_SLOT_KEY] ?? ''}
				<button
					class="slot featrow"
					class:empty={!chosen}
					class:active={b.inspector.isOpen({ id: 'feat', slotKey: SPECIES_SLOT_KEY, level: 1 })}
					data-inspected={b.inspector.isOpen({ id: 'feat', slotKey: SPECIES_SLOT_KEY, level: 1 }) ||
						undefined}
					onclick={() => b.inspector.toggle({ id: 'feat', slotKey: SPECIES_SLOT_KEY, level: 1 })}
				>
					<span class="lvl" class:done={!!chosen}>{$_('build.feats.fromSpecies')}</span>
					<span class="ftext">
						{#if chosen}
							<b>{rowName(b.row(chosen))}</b>
							<span class="clamp-2">{rowText(b.row(chosen))}</span>
						{:else}
							<b>{$_('build.notChosen')}</b>
							<span class="clamp-2">{$_('build.feats.notChosenHint')}</span>
						{/if}
					</span>
				</button>
			{/if}
			{#if b.feats.originFeatRef}
				<!-- granted, not chosen — so it is not a slot: the level badge reads "origin", there is no
				     empty state, and opening it leads to what the feat asks back rather than to a list. -->
				{@const owed = b.feats.originChoicesOwed}
				<button
					class="slot featrow"
					class:is-taken={owed === 0}
					class:empty={owed > 0}
					class:active={b.inspector.isOpen({ id: 'originFeat' })}
					data-inspected={b.inspector.isOpen({ id: 'originFeat' }) || undefined}
					onclick={() => b.inspector.toggle({ id: 'originFeat' })}
				>
					<span class="lvl">{$_('build.feats.origin')}</span>
					<span class="ftext">
						<b>{rowName(b.row(b.feats.originFeatRef))}</b>
						<span class="clamp-2">
							{owed > 0
								? $_('build.feats.originOwes', { values: { count: owed } })
								: rowText(b.row(b.feats.originFeatRef)) || $_('build.feats.grantedByBackground')}
						</span>
					</span>
				</button>
			{/if}

			<!-- a level's slots, then the ones a class feature grants (a Fighting Style): the same row,
			     and an open feature slot is named for the feature rather than "not chosen" -->
			{#each [...b.feats.featSlots, ...b.feats.featureSlots] as slot (slot.key)}
				{@const chosen = b.draft.slotFeats[slot.key] ?? ''}
				{@const multi = b.draft.classes.length > 1}
				<button
					class="slot featrow"
					class:empty={!chosen}
					class:active={b.inspector.isOpen({ id: 'feat', slotKey: slot.key, level: slot.level })}
					data-inspected={b.inspector.isOpen({
						id: 'feat',
						slotKey: slot.key,
						level: slot.level,
					}) || undefined}
					onclick={() => b.inspector.toggle({ id: 'feat', slotKey: slot.key, level: slot.level })}
				>
					<span class="lvl" class:done={!!chosen}>
						{multi ? `${slot.className.slice(0, 3)} ` : ''}L{slot.level}
					</span>
					<span class="ftext">
						{#if chosen === ASI}
							<b>{$_('build.feats.asi')}</b>
							<span class="clamp-2">{asiSummary(slot.key)}</span>
						{:else if chosen}
							<b>{rowName(b.row(chosen))}</b>
							<span class="clamp-2">{rowText(b.row(chosen))}</span>
						{:else}
							<b>{'feature' in slot ? slot.feature : $_('build.notChosen')}</b>
							<span class="clamp-2">
								{$_('feature' in slot ? 'build.feats.grantHint' : 'build.feats.notChosenHint')}
							</span>
						{/if}
					</span>
				</button>
			{/each}

			{#if !b.feats.choiceKeys.length && !b.feats.originFeatRef}
				<p class="subtext">{$_('build.feats.noSlots')}</p>
			{/if}
		</div>
	{/if}
</div>

<style>
	/* one slot per row: this card now sits in the narrower half of the pair, and a 280px minimum
	   forced it to overflow rather than reflow. */
	.slots {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-2);
	}
	.featrow {
		display: flex;
		gap: var(--space-2-5);
		align-items: flex-start;
		padding: var(--space-2) var(--space-2-5);
		border-radius: var(--radius-md);
		border: var(--border-thin) solid var(--color-border);
		background: var(--color-surface-2);
		text-align: start;
	}
	/* the badge itself is `.lvl` in build.css; a slot's says a WORD as well as a number ("origin"),
	   so it is padded and letter-spaced here */
	.lvl {
		text-transform: uppercase;
		letter-spacing: 0.06em;
		padding: var(--space-0-5) var(--space-1-5);
		margin-top: 1px;
	}
	.lvl.done {
		border-color: var(--color-good);
		color: var(--color-good);
	}
	.ftext {
		gap: var(--space-0-5);
	}
</style>
