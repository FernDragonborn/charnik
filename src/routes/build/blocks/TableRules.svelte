<script lang="ts">
	// The table's rules in one place, each with what it means: which books, how hard the app holds the
	// character to them, and how a short rest heals. They are set once a character, so the head carries
	// only the words of what is on; a section that needs its own rule has the switch on its own card.
	import Icon from '#lib/components/Icon.svelte';
	import SegmentedChoice from '#lib/components/SegmentedChoice.svelte';
	import { detailsMenu } from '#lib/actions/detailsMenu.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { SYSTEMS, SYSTEM_LABELS, SYSTEM_SHORT_LABELS } from '#lib/rules/pipeline.ts';
	import { ENFORCEMENT } from '#lib/character/rule-enforcement.ts';
	import type { SystemId } from '#lib/stores/app.svelte.ts';
	import { build } from '../build-view-model.svelte';
	import EditionSwitchDialog from './EditionSwitchDialog.svelte';
	const b = build;

	/** The edition the user asked for, while they confirm what it costs. */
	let pendingSystem = $state<SystemId | null>(null);
	const losing = $derived(pendingSystem ? b.edition.picksLostBySwitching(pendingSystem) : []);

	/** Switching outright when nothing is lost: a confirmation with an empty list is a dialog that
	 *  only ever costs a click. */
	function askSwitch(sys: SystemId) {
		if (sys === b.draft.system) return;
		if (b.edition.picksLostBySwitching(sys).length) pendingSystem = sys;
		else b.edition.switchSystem(sys);
	}

	const enforcement = $derived(b.draft.strict ? ENFORCEMENT.strict : ENFORCEMENT.free);
</script>

<details class="disclosure table-rules" use:detailsMenu>
	<summary class="pill-btn" aria-label={$_('build.rules.title')}>
		<b>{SYSTEM_SHORT_LABELS[b.draft.system]}</b> · {$_(`build.${enforcement}`)}
		<Icon name="chevron-down" size={12} />
	</summary>
	<div class="dropdown-menu rules-window">
		<h2>{$_('build.rules.title')}</h2>
		<div class="rule">
			<span class="rule-name">{$_('build.ruleset')}</span>
			{#if b.edit}
				<!-- a saved character is bound to the edition it was built in; converting is out of scope -->
				<b>{SYSTEM_LABELS[b.draft.system]}</b>
				<small>{$_('build.rulesetBound')}</small>
			{:else}
				<SegmentedChoice
					label={$_('build.ruleset')}
					value={b.draft.system}
					choices={SYSTEMS.map((id) => ({ id, label: SYSTEM_SHORT_LABELS[id] }))}
					onpick={askSwitch}
				/>
				<small>{$_('build.rules.rulesetHint')}</small>
			{/if}
		</div>
		<div class="rule">
			<span class="rule-name">{$_('build.enforcement')}</span>
			<SegmentedChoice
				label={$_('build.enforcement')}
				value={enforcement}
				choices={Object.values(ENFORCEMENT).map((id) => ({ id, label: $_(`build.${id}`) }))}
				onpick={(id) => (b.draft.strict = id === ENFORCEMENT.strict)}
			/>
			<small>{$_(b.draft.strict ? 'build.strictHint' : 'build.freeHint')}</small>
			<small>{$_('build.rules.perSection')}</small>
		</div>
		<div class="rule">
			<span class="rule-name">{$_('build.shortRest')}</span>
			<SegmentedChoice
				label={$_('build.shortRest')}
				value={b.draft.shortRestMode}
				choices={[
					{ id: 'dice', label: $_('build.shortRestDice') },
					{ id: 'half', label: $_('build.shortRestHalf') },
				]}
				onpick={(id) => (b.draft.shortRestMode = id)}
			/>
			<small>
				{$_(
					b.draft.shortRestMode === 'dice' ? 'build.shortRestDiceHint' : 'build.shortRestHalfHint',
				)}
			</small>
		</div>
	</div>
</details>

{#if pendingSystem}
	<EditionSwitchDialog
		system={SYSTEM_LABELS[pendingSystem]}
		from={SYSTEM_LABELS[b.draft.system]}
		{losing}
		onConfirm={() => {
			if (pendingSystem) b.edition.switchSystem(pendingSystem);
			pendingSystem = null;
		}}
		onCancel={() => (pendingSystem = null)}
	/>
{/if}

<style>
	.table-rules {
		flex: none;
	}
	summary {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		white-space: nowrap;
	}
	.rules-window {
		inset-inline: auto 0;
		inline-size: min(400px, calc(100vw - 2 * var(--space-4)));
		display: grid;
		gap: var(--space-3-5);
		padding: var(--space-4);
	}
	h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: var(--font-size-md);
	}
	.rule {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-1-5) var(--space-3);
	}
	.rule-name {
		font-weight: 600;
		font-size: var(--font-size-sm);
	}
	.rule small {
		flex-basis: 100%;
		color: var(--color-text-muted);
		font-size: var(--font-size-xs);
		line-height: 1.45;
	}
</style>
