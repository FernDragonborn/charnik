<script lang="ts">
	import { _ } from '#lib/i18n/index.ts';
	import { build, rowName } from '../build-view-model.svelte';
	import type { LoadedRow } from '#lib/content/loader.ts';
	import { abilityShortLabel } from '#lib/util/format.ts';
	import { contentLabel } from '#lib/content/entry-list.ts';
	import { ISSUE_KEY } from '#lib/effects/issues.ts';
	import { rowDetail } from '../rows';
	import SectionedPicker from './SectionedPicker.svelte';
	import { wheelSideways } from '#lib/actions/wheelSideways.ts';
	const b = build;
	/** The section of picks Strict would not offer; kept open, since it is there to be seen. */
	const OUTSIDE_RULES_KEY = 'outside-rules';

	let query = $state('');
	let previewId = $state<string | null>(null);
	let schools = $state<string[]>([]);
	let concentrationOnly = $state(false);
	let ritualOnly = $state(false);
	const book = $derived(b.spellPicks.active?.profile.spellbook);
	const preparing = $derived(!!book && b.spellPicks.preparing);
	const bookRefs = $derived(new Set(book?.entries.map((entry) => entry.spell)));

	const detail = $derived(rowDetail(previewId ? b.row(previewId) : undefined, 'spell'));
	const levelLabel = (level: number) =>
		level === 0
			? $_('build.spells.groupCantrips')
			: $_('build.spells.groupLevel', { values: { level } });
	const schoolsPresent = $derived(
		[
			...new Set(
				(b.spellPicks.active?.groups ?? [])
					.flatMap((group) => group.spells)
					.filter((spell) => !preparing || bookRefs.has(spell.effectiveId))
					.map((spell) => (spell.type === 'spell' ? String(spell.data.school) : ''))
					.filter(Boolean),
			),
		].sort(),
	);
	const outsideRules = $derived({
		key: OUTSIDE_RULES_KEY,
		label: $_('build.spells.groupOutsideRules'),
		rows: b.spellPicks.active?.outsideRules ?? [],
	});
	const sections = $derived(
		[
			outsideRules,
			...(b.spellPicks.active?.groups ?? []).map((group) => ({
				key: String(group.level),
				label: levelLabel(group.level),
				rows: group.spells.filter(passesFacets),
			})),
		].filter((section) => section.rows.length),
	);

	/** The section the walk's step asks from: the cantrips, or the highest level the list reaches. */
	const askedKey = $derived.by(() => {
		const step = b.guide.step;
		if (step?.kind !== 'spells') return null;
		const levels = (b.spellPicks.active?.groups ?? []).map((group) => group.level);
		if (step.key.startsWith('cantrips')) return levels.includes(0) ? '0' : null;
		const highest = Math.max(0, ...levels);
		return highest ? String(highest) : null;
	});

	function passesFacets(row: LoadedRow): boolean {
		if (row.type !== 'spell') return true;
		if (preparing && !bookRefs.has(row.effectiveId)) return false;
		if (schools.length && !schools.includes(String(row.data.school))) return false;
		if (concentrationOnly && !row.data.concentration) return false;
		if (ritualOnly && !row.data.ritual) return false;
		return true;
	}
	const toggleSchool = (school: string) =>
		(schools = schools.includes(school)
			? schools.filter((chosen) => chosen !== school)
			: [...schools, school]);
	const selectProfile = (id: string) => {
		b.spellPicks.profileId = id;
		b.spellPicks.preparing = false;
		previewId = null;
		schools = [];
	};
	const showPreparation = (prepare: boolean) => {
		b.spellPicks.preparing = prepare;
		previewId = null;
		query = '';
		schools = [];
		concentrationOnly = false;
		ritualOnly = false;
	};
	const profileName = (id: string, fallback: string) => {
		const choice = b.feats.spells.featSpellPicks.find(
			(taken) => `${taken.feat}.${taken.key}` === id,
		);
		if (!choice) return rowName(b.row(id)) || fallback;
		const list = b.feats.spells.featSpellListsFor(choice.key).find((row) => row.id === choice.list);
		return `${rowName(b.row(choice.feat))} · ${rowName(list)}`;
	};
</script>

{#if b.spellPicks.picker.length}
	<div class="profiles" role="group" aria-label={$_('build.spells.title')}>
		{#each b.spellPicks.picker as pc (pc.profile.classEffectiveId)}
			<button
				class="slot profile"
				class:active={b.spellPicks.active?.profile.classEffectiveId === pc.profile.classEffectiveId}
				aria-pressed={b.spellPicks.active?.profile.classEffectiveId === pc.profile.classEffectiveId}
				onclick={() => selectProfile(pc.profile.classEffectiveId)}
			>
				<span class="eyebrow">
					{profileName(pc.profile.classEffectiveId, pc.profile.className)} · {abilityShortLabel(
						pc.profile.ability,
						$_,
					)}
				</span>
				<span class="chips">
					<!-- a count with nothing to pick ("known 0/0") is left out; one over its cap stays -->
					{#if pc.profile.cantripCap || pc.cantripsChosen}
						<span class="tag" class:accent={pc.cantripsChosen < pc.profile.cantripCap}>
							{$_('build.spells.cantrips', {
								values: { chosen: pc.cantripsChosen, cap: pc.profile.cantripCap },
							})}
						</span>
					{/if}
					{#if pc.bookCounts}
						<span class="tag" class:accent={pc.bookCounts.learned < pc.bookCounts.cap}>
							{$_('build.spells.bookCount', {
								values: { chosen: pc.bookCounts.learned, cap: pc.bookCounts.cap },
							})}
						</span>
					{/if}
					{#if pc.profile.preparedCap || pc.leveledChosen}
						<span class="tag" class:accent={pc.leveledChosen < pc.profile.preparedCap}>
							{$_(
								pc.profile.prepareStyle === 'known'
									? 'build.spells.known'
									: 'build.spells.prepared',
								{ values: { chosen: pc.leveledChosen, cap: pc.profile.preparedCap } },
							)}
						</span>
					{/if}
				</span>
			</button>
		{/each}
	</div>
	{#if book}
		{#each book.grants as grant, index (index)}
			{#if grant.school}
				<span class="subtext">
					{$_('build.spells.schoolBookGrant', {
						values: {
							count: grant.count,
							level: grant.maxLevel,
							school: contentLabel('spellSchool', grant.school, $_),
						},
					})}
				</span>
			{/if}
		{/each}
	{/if}
	{#if b.spellPicks.activeFeat && b.spellPicks.activeFeat.spells === undefined}
		<p class="subtext">
			{$_(ISSUE_KEY.featSpellOwnershipMissing, {
				values: { source: rowName(b.row(b.spellPicks.activeFeat.feat)) },
			})}
		</p>
	{/if}
	{#snippet bookSwitch()}
		<div class="chips" role="group" aria-label={$_('nav.spellbook')}>
			<button
				class="pick-chip"
				class:on={!preparing}
				aria-pressed={!preparing}
				onclick={() => showPreparation(false)}
			>
				{$_('build.spells.learnForBook')}
			</button>
			<button
				class="pick-chip"
				class:on={preparing}
				aria-pressed={preparing}
				onclick={() => showPreparation(true)}
			>
				{$_('build.spells.prepareFromBook')}
			</button>
		</div>
	{/snippet}
	<SectionedPicker
		{...book ? { beside: bookSwitch } : {}}
		initiallyOpen={[OUTSIDE_RULES_KEY]}
		{askedKey}
		{sections}
		bind:query
		{previewId}
		takenIds={b.spellPicks.activeHeld}
		onpreview={(id) => (previewId = id)}
		ontake={b.spellPicks.toggleForActive}
		{detail}
		placeholder={$_('build.spells.search')}
	>
		{#snippet controls()}
			<div class="chips facets" use:wheelSideways>
				{#each schoolsPresent as school (school)}
					<button
						class="pick-chip"
						aria-pressed={schools.includes(school)}
						class:on={schools.includes(school)}
						onclick={() => toggleSchool(school)}
					>
						{contentLabel('spellSchool', school, $_)}
					</button>
				{/each}
				<button
					class="pick-chip"
					aria-pressed={concentrationOnly}
					class:on={concentrationOnly}
					onclick={() => (concentrationOnly = !concentrationOnly)}
				>
					{$_('build.spells.concentration')}
				</button>
				<button
					class="pick-chip"
					aria-pressed={ritualOnly}
					class:on={ritualOnly}
					onclick={() => (ritualOnly = !ritualOnly)}
				>
					{$_('build.spells.ritual')}
				</button>
			</div>
		{/snippet}
	</SectionedPicker>
{:else if b.classRow}
	<p class="subtext">{$_('build.spells.noCasting', { values: { class: rowName(b.classRow) } })}</p>
{:else}
	<p class="subtext">{$_('build.spells.needClass')}</p>
{/if}

<style>
	.profiles {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		flex: none;
	}
	.profile {
		display: flex;
		flex: 1;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1-5) var(--space-2);
		padding: var(--space-1-5) var(--space-2);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius);
	}
	/* one line that scrolls sideways: wrapped, the filters take two or three rows of the list. The
	   padding is the focus ring's room, which a scrolling box would clip. */
	.facets {
		flex: none;
		flex-wrap: nowrap;
		overflow-x: auto;
		scrollbar-width: none;
		padding: var(--space-0-5);
		margin: calc(-1 * var(--space-0-5));
	}
	.facets > button {
		flex: none;
	}
</style>
