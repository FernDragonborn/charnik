<script lang="ts">
	// Languages. A flat multi-select — there is nothing to compare and nothing to preview, so this
	// pane is deliberately just the chips and a count.
	//
	// It still opens with the SAME search row as every other picker and walks with the same keys:
	// thirty-five rows is a list, and a list the keyboard cannot reach is one ui.md §5 does not
	// allow. Enter takes or drops the highlighted language, because here reading and taking are the
	// same act — a language has nothing to read.
	import { isStrictIn } from '#lib/character/rule-enforcement.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { build, rowName } from '../build-view-model.svelte';
	import { filterByName } from '../rows';
	import { PickerReading } from '../picker-reading.svelte';
	import PickerSearch from './PickerSearch.svelte';
	import OwnEntries from './OwnEntries.svelte';
	import { provenance } from '#lib/actions/provenance.ts';
	const b = build;

	let query = $state('');
	let highlighted = $state<string | null>(null);
	const shown = $derived(filterByName(b.languageList, query));

	// One line per source of languages — the edition's rule, the species, the background, a class
	// feature — with what it teaches outright and how many it leaves to choose, so the count owed
	// says whose it is.
	const ledger = $derived.by(() => {
		const { granted, choicesFrom } = b.languages.languagesGranted;
		const sources = [
			...new Set([...granted.map((g) => g.from), ...choicesFrom.map((c) => c.from)]),
		];
		return sources.map((from) => ({
			key: from?.effectiveId ?? '',
			label: from
				? $_('build.languages.from', { values: { source: rowName(from) } })
				: $_('build.languages.everyoneSource'),
			text: [
				granted
					.filter((g) => g.from === from)
					.map((g) => rowName(g.row))
					.join(', '),
				choicesFrom
					.filter((c) => c.from === from)
					.map((c) => $_('build.languages.choose', { values: { count: c.count } }))
					.join(''),
			]
				.filter(Boolean)
				.join(' · '),
		}));
	});

	const pickerId = $props.id();
	const picker = new PickerReading(
		() => ({
			ids: shown.map((r) => r.effectiveId),
			previewId: highlighted,
			onpreview: (id) => (highlighted = id),
			// there is no article to open here, so Enter goes straight through to the toggle
			onenter: (id) => {
				b.languages.toggleLanguage(id);
			},
		}),
		pickerId,
	);
</script>

<ul class="language-ledger">
	{#each ledger as line (line.key)}
		<li>
			<span class="eyebrow">{line.label}</span>
			<span>{line.text}</span>
		</li>
	{/each}
	{#if b.languages.languagesGranted.choices}
		<li class="owed" class:done={!b.languages.languagesOwed}>
			<span class="eyebrow">{$_('build.languages.stillToChoose')}</span>
			<b>{b.languages.languagesOwed}</b>
		</li>
	{/if}
</ul>

<PickerSearch
	bind:query
	bind:element={picker.search}
	placeholder={$_('build.languages.search')}
	count={shown.length}
	onkeydown={picker.fromSearch}
	listId={picker.listId}
	activeId={picker.activeId}
/>

<div
	class="chips"
	id={picker.listId}
	role="listbox"
	aria-multiselectable="true"
	aria-label={$_('build.inspector.options')}
	tabindex="-1"
	onkeydown={picker.fromOptions}
>
	{#each shown as row (row.effectiveId)}
		{@const grant = b.languages.languagesGranted.granted.find((g) => g.row.id === row.id)}
		{@const dropped = b.languages.isLanguageDropped(row.effectiveId)}
		{@const on = grant ? !dropped : b.draft.selectedLanguages.includes(row.effectiveId)}
		{@const locked = !!grant && isStrictIn(b.draft, 'languages')}
		{@const full = !on && !grant && b.languages.languagesFull}
		<!-- a language the rules give is locked on in Strict, the way a background's tool is, and the
		     chip says where it came from; Free may take it off -->
		<button
			class="pick-chip"
			id={picker.optionId(row.effectiveId)}
			role="option"
			aria-selected={on}
			aria-disabled={locked || full || undefined}
			class:is-blocked={full}
			class:on
			class:is-active={row.effectiveId === highlighted}
			use:provenance={grant
				? grant.from
					? $_('build.languages.fromFeature', { values: { feature: rowName(grant.from) } })
					: $_('build.languages.everyone')
				: full
					? $_('build.languages.full')
					: ''}
			onclick={() => b.languages.toggleLanguage(row.effectiveId)}
		>
			{rowName(row)}
		</button>
	{:else}
		<p class="subtext">{$_('build.inspector.noMatch', { values: { query } })}</p>
	{/each}
</div>

<OwnEntries
	label={$_('build.own.languages')}
	placeholder={$_('build.own.languagesHint')}
	bind:entries={b.draft.customLanguages}
/>

<style>
	.language-ledger {
		list-style: none;
		margin: 0 0 var(--space-2);
		padding: 0;
		display: grid;
		gap: var(--space-1);
		font-size: var(--font-size-sm);
	}
	.language-ledger li {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-2);
		align-items: baseline;
	}
	.language-ledger .owed b {
		color: var(--color-warning);
	}
	.language-ledger .owed.done b {
		color: var(--color-good);
	}
</style>
