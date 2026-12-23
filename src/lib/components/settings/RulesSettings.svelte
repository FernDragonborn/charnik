<script lang="ts">
	// What the table plays by: the editions the compendium and search show, and how a crit doubles
	// damage. The edition a NEW character is built in is chosen in the builder.
	import { _ } from '#lib/i18n/index.ts';
	import { app, type SystemId } from '#lib/stores/app.svelte.ts';
	import { SYSTEMS, SYSTEM_LABELS } from '#lib/rules/pipeline.ts';
	import { CRIT_METHOD, type CritMethod } from '#lib/rules/dice.ts';
	import { toast } from '#lib/toast/toast.ts';
	import SegmentedChoice from '../SegmentedChoice.svelte';

	// a closed vocabulary: the id is the fact, and its name and hint are catalog entries derived from
	// it, so a method is spelled in exactly one place (docs/internals/ui.md ▸ Strings live in the catalogs)
	const CRIT_METHODS: CritMethod[] = [CRIT_METHOD.classic, CRIT_METHOD.loyal];

	// the last edition stays: with none, the compendium has nothing to show
	function toggleEdition(event: Event & { currentTarget: HTMLInputElement }, id: SystemId) {
		const on = app.activeEditions.includes(id);
		if (on && app.activeEditions.length === 1) {
			event.currentTarget.checked = true;
			// the press is answered, not swallowed: it says why the last edition stays
			toast($_('settings.editionLastKept'));
			return;
		}
		app.activeEditions = on
			? app.activeEditions.filter((e) => e !== id)
			: [...app.activeEditions, id];
	}
</script>

<section class="sec-head">
	<h2>{$_('settings.section.rules')}</h2>
	<p class="sec-note">{$_('settings.rules.blurb')}</p>
</section>

<div class="setting-row">
	<span class="setting-label" id="shown-editions" data-setting="settings.general.editions">
		{$_('settings.general.editions')}
	</span>
	<div class="setting-options" role="group" aria-labelledby="shown-editions">
		{#each SYSTEMS as system (system)}
			<label class="edition">
				<input
					type="checkbox"
					checked={app.activeEditions.includes(system)}
					onchange={(event) => toggleEdition(event, system)}
				/>
				{SYSTEM_LABELS[system]}
			</label>
		{/each}
	</div>
</div>

<div class="setting-row">
	<span class="setting-label" data-setting="settings.general.crit">
		{$_('settings.general.crit')}
	</span>
	<div class="setting-options">
		<SegmentedChoice
			label={$_('settings.general.crit')}
			value={app.critMethod}
			choices={CRIT_METHODS.map((id) => ({ id, label: $_(`settings.general.critName.${id}`) }))}
			onpick={(id) => (app.critMethod = id)}
		/>
	</div>
</div>
<dl class="crit-examples">
	{#each CRIT_METHODS as method (method)}
		<div class:chosen={app.critMethod === method}>
			<dt>{$_(`settings.general.critName.${method}`)}</dt>
			<dd>
				{$_(`settings.general.critHint.${method}`)}
				<span>{$_(`settings.general.critExample.${method}`)}</span>
			</dd>
		</div>
	{/each}
</dl>
<p class="sec-note">{$_('settings.general.critNote')}</p>

<style>
	.edition {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-1-5) var(--space-3) var(--space-1-5) 0;
		cursor: pointer;
	}
	.edition input {
		inline-size: var(--size-4);
		block-size: var(--size-4);
		margin: 0;
		accent-color: var(--color-accent);
	}
	.crit-examples {
		display: grid;
		gap: var(--space-2);
		margin: 0 0 var(--space-3);
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}
	.crit-examples .chosen {
		color: var(--color-text);
	}
	.crit-examples dt {
		font-weight: 600;
	}
	.crit-examples dd {
		margin: 0;
	}
	.crit-examples dd span {
		display: block;
	}
</style>
