<script lang="ts">
	// Class, subclass, level — and everything those levels actually handed over. A character is not
	// necessarily built at level 1, so the feature list is the proof: every level up to this one is
	// listed, plus the next few, so nothing arrives unexplained and nothing is silently skipped.
	import SectionRules from './SectionRules.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { provenance } from '#lib/actions/provenance.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { build, rowName, rowOfType } from '../build-view-model.svelte';
	import { rowDetail, rowText, savesLabel } from '../rows';
	import { classFeatureLines } from '#lib/build/derive.ts';
	import PickerCard from './PickerCard.svelte';
	import { MULTICLASS_MIN_SCORE, unmetMulticlassPrereq } from '#lib/rules/multiclass.ts';
	import { multiclassScoresLabel } from '#lib/util/format.ts';
	const b = build;

	/** The scores a class asks of a multiclassed character, when this one falls short — said beside
	 *  the class, never enforced: the table may waive it. Null when met or single-classed. */
	function unmetPrereq(cell: string | undefined): string | null {
		const sheet = b.sheet;
		if (b.draft.classes.length < 2 || !sheet) return null;
		const unmet = unmetMulticlassPrereq(cell, (a) => sheet.abilities[a].score.value);
		return unmet && multiclassScoresLabel(unmet, MULTICLASS_MIN_SCORE, $_);
	}

	const features = $derived(
		b.graph
			? classFeatureLines({
					classes: b.draft.classes,
					graph: b.graph,
					system: b.draft.system,
					nameOf: (r) => rowName(r),
				})
			: [],
	);
	const gained = $derived(features.filter((f) => f.gained));
	/** Brought by the level a level-up is placing — marked, so the player sees what the level did. */
	const isNew = (f: (typeof features)[number]) =>
		b.levelUp.from !== null && f.level > b.levelUp.savedLevelOf(f.classId);
	const upcoming = $derived(features.filter((f) => !f.gained));

	/** Multiclass features are two lists that happen to share a sheet, not one list: a Wizard's
	 *  Spellcasting and a Cleric's Spellcasting are different features with the same name, and
	 *  interleaving them by level makes neither readable. Single-class collapses to one group with
	 *  no heading, so nothing is added for the common case. */
	const byClass = $derived.by(() => {
		const groups = new Map<string, typeof features>();
		for (const f of features) groups.set(f.className, [...(groups.get(f.className) ?? []), f]);
		return [...groups].map(([className, lines]) => ({
			className,
			gained: lines.filter((f) => f.gained),
			upcoming: lines.filter((f) => !f.gained),
		}));
	});
	const multi = $derived(byClass.length > 1);

	/** A feature's prose is clamped to two lines here, so clicking one opens the rest — the same
	 *  article card the pickers use, because this is the same act of reading a content row. */
	let card = $state<HTMLElement | null>(null);
	let readingId = $state<string | null>(null);
	const readingRow = $derived(features.find((f) => f.row.effectiveId === readingId)?.row);
	const detail = $derived(rowDetail(readingRow, 'class_feature'));
	const readFeature = (id: string) => (readingId = readingId === id ? null : id);
</script>

<div class="card" bind:this={card}>
	<div class="card-head">
		<span class="eyebrow">{$_('build.classes.title')}</span>
		<SectionRules section="classes" />
		<span class="spacer"></span>
		<span class="trail">
			{$_('build.classes.featureCount', { values: { count: gained.length } })}
		</span>
		{#if b.formPicks.cap > 0}
			<!-- only where a feature has forms chosen ahead of time (2024 Wild Shape); the count is on
			     the button because an unfinished grant is a choice nobody would go looking for -->
			<button
				class="pill-btn"
				class:accent={b.inspector.isOpen({ id: 'forms' })}
				data-inspected={b.inspector.isOpen({ id: 'forms' }) || undefined}
				onclick={() => b.inspector.toggle({ id: 'forms' })}
			>
				{$_('build.forms.picks', {
					values: { chosen: b.formPicks.chosen, cap: b.formPicks.cap },
				})}
			</button>
		{/if}
		{#if b.optionPicks.cap > 0}
			<!-- only where a feature asks for a choice (a Pact Boon, the Eldritch Invocations); the
			     count is on the button for the same reason it is on the forms' -->
			<button
				class="pill-btn"
				class:accent={b.inspector.isOpen({ id: 'options' })}
				data-inspected={b.inspector.isOpen({ id: 'options' }) || undefined}
				onclick={() => b.inspector.toggle({ id: 'options' })}
			>
				{$_('build.options.picks', {
					values: { chosen: b.optionPicks.chosen, cap: b.optionPicks.cap },
				})}
			</button>
		{/if}
		<button
			class="pill-btn"
			onclick={() => b.classRows.addClass()}
			disabled={!b.classRows.canRaiseLevel}
		>
			<Icon name="plus" size={12} />
			{$_('build.classes.multiclass')}
		</button>
	</div>

	{#each b.draft.classes as cls, i (cls.rowId)}
		{@const clsRow = rowOfType(b.row(cls.classId), 'class')}
		{@const subs = b.subclassesFor(cls.classId)}
		{@const subRow = rowOfType(b.row(cls.subclassId), 'subclass')}
		{@const subDue = Number(clsRow?.data.subclass_level ?? 0)}
		{@const named = { values: { name: rowName(clsRow) || $_('build.classes.classWord') } }}
		<!-- Strict on a level-up settles what the character has played: the level it reached does not go
		     back down, and the class it took is not un-taken. Both say so on the control; Free is the
		     way out. -->
		{@const lowerBlocked = !!b.settledIn('classes') && !b.classRows.canLowerLevel(i)}
		{@const removeBlocked = i > 0 && !b.classRows.canRemoveClass(i)}
		<div class="classrow">
			<button
				class="slot pickbtn"
				class:empty={!clsRow}
				class:active={b.inspector.isOpen({ id: 'class', index: i })}
				data-inspected={b.inspector.isOpen({ id: 'class', index: i }) || undefined}
				onclick={() => b.inspector.toggle({ id: 'class', index: i })}
			>
				<b>
					{clsRow
						? rowName(clsRow)
						: $_(i === 0 ? 'build.classes.chooseClass' : 'build.classes.chooseAnotherClass')}
				</b>
				<small>
					{clsRow
						? $_('build.classes.classMeta', {
								values: {
									die: String(clsRow.data.hit_die),
									saves: savesLabel(clsRow.data.saves, $_),
								},
							})
						: $_('build.classes.classHint')}
				</small>
			</button>

			{#if subs.length}
				<button
					class="slot pickbtn sub"
					class:empty={!subRow && subDue > 0 && cls.level >= subDue}
					class:active={b.inspector.isOpen({ id: 'subclass', index: i })}
					data-inspected={b.inspector.isOpen({ id: 'subclass', index: i }) || undefined}
					onclick={() => b.inspector.toggle({ id: 'subclass', index: i })}
				>
					<b>{subRow ? rowName(subRow) : $_('build.classes.subclass')}</b>
					<small>
						{subRow
							? $_('build.classes.subclassChosen')
							: $_(
									cls.level >= subDue ? 'build.classes.subclassDue' : 'build.classes.subclassOpens',
									{ values: { level: subDue } },
								)}
					</small>
				</button>
			{/if}

			<span class="stepper level">
				<!-- `aria-disabled`, not `disabled`: a control that says why it will not move has to be
				     reachable by the pointer AND the keyboard to say it, and a disabled button is neither.
				     The refusal itself lives in the view-model, where every caller meets it. -->
				<button
					aria-label={$_('build.classes.lowerLevel', named)}
					aria-disabled={lowerBlocked ? true : undefined}
					class:is-blocked={lowerBlocked}
					use:provenance={lowerBlocked ? $_('build.strictSettled') : ''}
					onclick={() => b.classRows.bumpClassLevel(i, -1)}
				>
					<Icon name="minus" size={12} />
				</button>
				<span class="base">{cls.level}</span>
				<button
					aria-label={$_('build.classes.raiseLevel', named)}
					onclick={() => b.classRows.bumpClassLevel(i, 1)}
					disabled={!b.classRows.canRaiseLevel}
				>
					<Icon name="plus" size={12} />
				</button>
			</span>
			{#if i > 0}
				<button
					class="icon-button"
					class:is-blocked={removeBlocked}
					aria-disabled={removeBlocked ? true : undefined}
					use:provenance={removeBlocked
						? $_('build.strictSettled')
						: $_('build.classes.removeClass')}
					aria-label={$_('build.classes.removeClass')}
					onclick={() => b.classRows.removeClass(i)}
				>
					<Icon name="x" size={12} />
				</button>
			{/if}
		</div>
		{@const unmet = unmetPrereq(clsRow?.data.multiclass_prereq)}
		{#if unmet}
			<p class="prereq">{$_('build.classes.prereqUnmet', { values: { scores: unmet } })}</p>
		{/if}
	{/each}

	{#snippet featureGrid(gainedLines: typeof features, upcomingLines: typeof features)}
		<div class="features">
			{#each gainedLines as f (`${f.className}:${f.row.effectiveId}:${f.level}`)}
				{@const prose = rowText(f.row)}
				<button
					class="feature readable"
					class:reading={f.row.effectiveId === readingId}
					data-entry={f.row.effectiveId}
					use:provenance={$_('build.picker.readMore')}
					onclick={() => readFeature(f.row.effectiveId)}
				>
					<span class="lvl" class:sub={f.fromSubclass && !isNew(f)} class:is-new={isNew(f)}>
						{f.level}
					</span>
					<span class="ftext">
						<b>
							{rowName(f.row)}{#if isNew(f)}<span class="new-tag">
									{$_('build.classes.new')}
								</span>{/if}
						</b>
						{#if prose}<span class="clamp-2">{prose}</span>{/if}
					</span>
				</button>
			{/each}
			{#each upcomingLines as f (`${f.className}:${f.row.effectiveId}:${f.level}`)}
				<div class="feature ahead">
					<span class="lvl">{f.level}</span>
					<span class="ftext">
						<b>{rowName(f.row)}</b>
						<span class="clamp-2">
							{$_(f.fromSubclass ? 'build.classes.arrivesFromSubclass' : 'build.classes.arrives', {
								values: { level: f.level },
							})}
						</span>
					</span>
				</div>
			{/each}
		</div>
	{/snippet}

	{#if features.length}
		{#if multi}
			{#each byClass as g (g.className)}
				<div class="clsgroup">
					<div class="clslabel">
						<span class="eyebrow">{g.className}</span>
						<span class="trail">
							{$_('build.classes.featureCount', { values: { count: g.gained.length } })}
						</span>
					</div>
					{@render featureGrid(g.gained, g.upcoming)}
				</div>
			{/each}
		{:else}
			{@render featureGrid(gained, upcoming)}
		{/if}
	{/if}
</div>

{#if readingId && card && readingRow}
	<PickerCard
		picker={card}
		entryId={readingId}
		title={rowName(readingRow)}
		{detail}
		taken={false}
		onclose={() => (readingId = null)}
	/>
{/if}

<style>
	.classrow {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-1-5) 0;
		border-top: var(--border-thin) solid var(--color-border);
	}
	.prereq {
		margin: 0 0 var(--space-1-5);
		color: var(--color-warning);
		font-size: var(--font-size-sm);
	}
	.classrow:first-of-type {
		border-top: 0;
		padding-top: 0;
	}
	.pickbtn {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
		padding: var(--space-1-5) var(--space-2-5);
		border-color: var(--color-border);
		background: var(--color-surface-2);
	}
	.pickbtn.sub {
		flex: 0 1 190px;
	}
	.pickbtn b {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-sm);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pickbtn small {
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
	}
	/* a phone's row holds the class name whole: subclass, level and removal go on the line under it */
	@media (max-width: 640px) {
		.classrow {
			flex-wrap: wrap;
		}
		.pickbtn:not(.sub) {
			flex-basis: 100%;
		}
		.pickbtn.sub {
			flex: 1 1 0;
		}
		.stepper {
			margin-inline-start: auto;
		}
	}
	.features {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
		gap: var(--space-1) var(--space-4);
		margin-top: var(--space-2-5);
		padding-top: var(--space-2-5);
		border-top: var(--border-thin) solid var(--color-border);
	}
	/* one block per class, so two Spellcastings never sit side by side unlabelled */
	.clsgroup + .clsgroup {
		margin-top: var(--space-1-5);
	}
	.clslabel {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		margin-top: var(--space-2-5);
		padding-top: var(--space-2-5);
		border-top: var(--border-thin) solid var(--color-border);
	}
	.clsgroup .features {
		margin-top: var(--space-1);
		padding-top: 0;
		border-top: 0;
	}
	.feature {
		display: flex;
		gap: var(--space-2);
		align-items: flex-start;
		padding: var(--space-1) 0;
	}
	/* a gained feature is two clamped lines, so it says so and opens the rest */
	.feature.readable {
		all: unset;
		box-sizing: border-box;
		display: flex;
		gap: var(--space-2);
		align-items: flex-start;
		width: 100%;
		padding: var(--space-1) var(--space-1-5);
		margin: 0 calc(-1 * var(--space-1-5));
		border-radius: var(--radius-sm);
		cursor: pointer;
		text-align: start;
	}
	.feature.readable:hover {
		background: var(--color-surface-2);
	}
	.feature.readable:focus-visible {
		outline: var(--focus-ring);
		outline-offset: -2px;
	}
	.feature.reading {
		background: var(--color-accent-soft);
	}
	.feature.reading b {
		color: var(--color-accent-bright);
	}
	.feature.ahead {
		opacity: 0.55;
	}
	/* the badge itself is `.lvl` in build.css; this row makes it a fixed, centred column */
	.lvl {
		min-width: var(--size-5);
		text-align: center;
	}
	.lvl.sub {
		border-color: var(--color-accent-deep);
		color: var(--color-accent-bright);
	}
</style>
