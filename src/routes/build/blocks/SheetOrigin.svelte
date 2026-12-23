<script lang="ts">
	// Origin — species (+ its lineage) and background, side by side. Each is a `.slot`: filled it
	// shows what the choice actually gave, empty it shows what it WILL give and reads crimson,
	// because an empty origin is the most common reason a draft can't be saved.
	import { _ } from '#lib/i18n/index.ts';
	import { build, rowName } from '../build-view-model.svelte';
	import { skillLabel } from '../rows';
	import { splitList } from '#lib/content/schemas.ts';
	import { abilityShortLabel, titleCase } from '#lib/util/format.ts';
	import { metres } from '#lib/combat/constants.ts';
	import { contentLabel } from '#lib/content/entry-list.ts';
	import { BOOST_CARRIER } from '#lib/build/rules.ts';
	import type { InspectorTarget } from '../inspector.svelte';
	const b = build;

	const species = $derived(b.origin.speciesRow);
	const lineage = $derived(b.origin.speciesOptionRow);
	const background = $derived(b.origin.backgroundRow);

	const bgSkills = $derived(splitList(background?.data.skills).map((s) => skillLabel(s, $_)));
	// a tool is an item id: its row's name in the reader's language ("Calligrapher's Supplies"), the id
	// read as words only when the edition has no such row
	const bgTools = $derived(
		splitList(background?.data.tools).map((id) => {
			const row = b.kit.itemRow(id);
			return row ? rowName(row) : titleCase(id);
		}),
	);
	const bgBoosts = $derived(
		splitList(background?.data.ability_choices).map((a) => abilityShortLabel(a, $_)),
	);

	const open = (target: InspectorTarget) => b.inspector.toggle(target);
</script>

<div class="card origin">
	<div class="pair">
		<button
			class="slot block"
			class:empty={!species}
			class:active={b.inspector.isOpen({ id: 'species' })}
			data-inspected={b.inspector.isOpen({ id: 'species' }) || undefined}
			onclick={() => open({ id: 'species' })}
		>
			<span class="eyebrow">{$_('build.origin.species')}</span>
			{#if species}
				<b class="pickname">{rowName(species)}</b>
				<span class="mini">
					{$_('build.origin.speciesMeta', {
						values: {
							size: contentLabel('creatureSize', species.data.size, $_),
							feet: Number(species.data.speed),
							metres: metres(Number(species.data.speed)),
						},
					})}{#if species.data.creature_type}{' · ' +
							contentLabel('creatureType', species.data.creature_type, $_)}{/if}
				</span>
			{:else}
				<b class="pickname">{$_('build.notChosen')}</b>
				<span class="mini">{$_('build.origin.speciesHint')}</span>
			{/if}
		</button>

		{#if b.origin.speciesOptions.length}
			<button
				class="slot block"
				class:empty={!lineage}
				class:active={b.inspector.isOpen({ id: 'speciesOption' })}
				data-inspected={b.inspector.isOpen({ id: 'speciesOption' }) || undefined}
				onclick={() => open({ id: 'speciesOption' })}
			>
				<span class="eyebrow">{b.origin.speciesOptionLabel}</span>
				<b class="pickname">{lineage ? rowName(lineage) : $_('build.notChosen')}</b>
				<span class="mini">
					{$_(lineage ? 'build.origin.lineageChosen' : 'build.origin.lineageAsk', {
						values: { species: rowName(species) },
					})}
				</span>
			</button>
		{/if}

		<button
			class="slot block"
			class:empty={!background}
			class:active={b.inspector.isOpen({ id: 'background' })}
			data-inspected={b.inspector.isOpen({ id: 'background' }) || undefined}
			onclick={() => open({ id: 'background' })}
		>
			<span class="eyebrow">{$_('build.origin.background')}</span>
			{#if background}
				<b class="pickname">{rowName(background)}</b>
				<span class="chips tags">
					{#each bgSkills as s (s)}<span class="tag gold">{s}</span>{/each}
					{#each bgTools as t (t)}<span class="tag muted">{t}</span>{/each}
					{#if Number(background.data.languages) > 0}
						<span class="tag muted">
							{$_('build.origin.backgroundLanguages', {
								values: { count: Number(background.data.languages) },
							})}
						</span>
					{/if}
					{#each bgBoosts as a (a)}<span class="tag gold">{a}</span>{/each}
				</span>
			{:else}
				<b class="pickname">{$_('build.notChosen')}</b>
				<span class="chips tags">
					<!-- what a background gives is data, so an unchosen one promises nothing countable: two
					     skills is the SRD's usual shape, not a rule, and a number here would be inventing
					     game data on a card that has none yet -->
					<span class="tag muted">{$_('build.origin.backgroundSkillsUnknown')}</span>
					<span class="tag muted">{$_('build.origin.backgroundTool')}</span>
					{#if b.abilities.boostCarrier === BOOST_CARRIER.background}
						<span class="tag muted">{$_('build.origin.backgroundBoosts')}</span>
					{/if}
				</span>
			{/if}
		</button>
	</div>
	{#if b.origin.speciesSpellAbilities.length > 1}
		<label class="origin-casting">
			<span class="mini">{$_('build.origin.spellAbility')}</span>
			<select
				value={b.draft.speciesSpellAbility ?? b.origin.speciesSpellAbilities[0]}
				onchange={(event) => {
					const chosen = event.currentTarget.value;
					b.draft.speciesSpellAbility =
						b.origin.speciesSpellAbilities.find((a) => a === chosen) ?? null;
				}}
			>
				{#each b.origin.speciesSpellAbilities as ability (ability)}
					<option value={ability}>{abilityShortLabel(ability, $_)}</option>
				{/each}
			</select>
		</label>
	{/if}
	{#if b.origin.speciesCantripOptions.length}
		<label class="origin-casting">
			<span class="mini">{$_('build.origin.speciesCantrip')}</span>
			<select
				value={b.draft.speciesCantrip ?? ''}
				onchange={(event) => (b.draft.speciesCantrip = event.currentTarget.value || null)}
			>
				<option value="" disabled>{$_('build.origin.speciesCantripAsk')}</option>
				{#each b.origin.speciesCantripOptions as spell (spell.effectiveId)}
					<option value={spell.effectiveId}>{rowName(spell)}</option>
				{/each}
			</select>
		</label>
	{/if}
</div>

<style>
	.origin-casting {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		margin-block-start: var(--space-2);
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: var(--space-2-5);
		align-items: stretch;
	}
	.slot.block {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-2-5) var(--space-3);
		border-color: var(--color-border);
		background: var(--color-surface-2);
	}
	.pickname {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-md);
	}
	.mini {
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
		line-height: 1.45;
	}
	/* layout is the global .chips; what stays here is where this one sits */
	.tags {
		margin-top: var(--space-0-5);
	}
</style>
