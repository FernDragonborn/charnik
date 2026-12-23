<script lang="ts">
	// Tool proficiencies: what the class leaves to choose, then every tool as a chip, then the ones a
	// player writes in. Chips rather than typed words because a tool has a row — which is where the
	// ability its check uses comes from — and the typed list is there for a trade no pack ships.
	import { _ } from '#lib/i18n/index.ts';
	import { build, rowName } from '../build-view-model.svelte';
	import OwnEntries from './OwnEntries.svelte';
	import { provenance } from '#lib/actions/provenance.ts';
	const b = build;
</script>

{#each b.tools.classToolSlots as slot (`${slot.row.effectiveId}:${slot.index}`)}
	<label>
		{$_('build.tools.classChoice', { values: { class: rowName(slot.row) } })}
		<select
			value={slot.picked}
			onchange={(event) =>
				b.tools.setClassTool(slot.row.effectiveId, slot.index, event.currentTarget.value)}
		>
			<option value="">{$_('build.tools.choose')}</option>
			{#each slot.options as tool (tool.effectiveId)}
				<option value={tool.id}>{rowName(tool)}</option>
			{/each}
		</select>
	</label>
{/each}
<div class="chips" role="group" aria-label={$_('build.tools.label')}>
	{#each b.tools.toolList as row (row.effectiveId)}
		{@const fromBackground = b.tools.backgroundTools.includes(row.id)}
		{@const fromFeat = !fromBackground && b.feats.proficiencies.featToolPicks.includes(row.id)}
		{@const fromClass = !fromBackground && !fromFeat && b.tools.classTools.includes(row.id)}
		{@const granted = fromBackground || fromFeat || fromClass}
		{@const on = granted || b.draft.selectedTools.includes(row.id)}
		<!-- a background's tool is locked on, the way its skills are: it is not a pick. So is one a
		     feat's choice granted — it is un-picked where it was picked. `aria-disabled` so the chip can
		     still be reached to say so (ui.md ▸ rule 10) -->
		<button
			class="pick-chip"
			aria-pressed={on}
			class:on
			aria-disabled={granted ? true : undefined}
			use:provenance={fromBackground
				? $_('build.tools.fromBackground')
				: fromFeat
					? $_('build.tools.fromFeat')
					: fromClass
						? $_('build.tools.fromClass')
						: ''}
			onclick={() => b.tools.toggleTool(row.id)}
		>
			{rowName(row)}
		</button>
	{:else}
		<p class="subtext">{$_('build.tools.none')}</p>
	{/each}
</div>

<OwnEntries
	label={$_('build.own.tools')}
	placeholder={$_('build.own.toolsHint')}
	bind:entries={b.draft.customTools}
/>
