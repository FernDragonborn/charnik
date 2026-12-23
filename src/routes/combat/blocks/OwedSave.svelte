<script lang="ts">
	// The concentration save a hit owes, asked right under the hit points the hit was taken from, on
	// every layout: the spell and the damage, the DC the damage sets — suggested, and the table's to
	// overrule — the roll, and the way to wave it off. The oldest save first: two hits before a roll
	// are two saves.
	//
	// The roll is answered in the same place: the line turns into what came up and whether the spell
	// holds, stands long enough to be read and goes. With another save owed the next question does not
	// wait: it takes the line at once and carries the number at its start.
	import Icon from '#lib/components/Icon.svelte';
	import D20Face, { D20_TONE } from '#lib/components/D20Face.svelte';
	import DiceIcon from '#lib/components/DiceIcon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { rescueFocus } from '#lib/actions/rescueFocus.ts';
	import { submitOnEnter } from '#lib/actions/submitOnEnter.ts';
	import { playFromStart } from '#lib/actions/playFromStart.ts';
	import { signed } from '#lib/util/format.ts';
	import { combat } from '../combat-view-model.svelte';

	/** Long enough to read a number and one word after the die has landed. */
	const ANSWER_STANDS_MS = 2600;

	const conc = $derived(combat.conc);
	const answer = $derived(combat.hp.concentrationAnswer);
	$effect(() => {
		if (!answer) return;
		const timer = setTimeout(() => (combat.hp.concentrationAnswer = null), ANSWER_STANDS_MS);
		return () => clearTimeout(timer);
	});
	const owed = $derived(combat.hp.owedConcentrationSaves);
</script>

{#snippet face(total: number, held: boolean)}
	{#key answer}
		<D20Face {total} tone={held ? D20_TONE.success : D20_TONE.failure} lands />
	{/key}
{/snippet}

{#if conc && owed[0]}
	{@const save = owed[0]}
	<div
		class="owed-save"
		role="group"
		aria-label={$_('combat.conc.keep', { values: { spell: conc.label } })}
		use:playFromStart
		use:submitOnEnter={combat.rollConcentrationSave}
	>
		{#if answer}{@render face(answer.total, answer.held)}{:else}<Icon
				name="target"
				size={16}
			/>{/if}
		<span class="owed-said" role="status">
			<b>{conc.label}</b>
			<small>−{save.damage}</small>{#if owed.length > 1}<small>· 1/{owed.length}</small>{/if}
		</span>
		<label class="owed-dc">
			{$_('combat.conc.dc')}
			<input
				type="number"
				min="1"
				inputmode="numeric"
				bind:value={save.dc}
				aria-label={$_('combat.hp.concentrationDc')}
			/>
		</label>
		<button
			type="button"
			class="owed-roll"
			aria-label={$_('combat.conc.roll', { values: { mod: signed(combat.concentrationSaveMod) } })}
			use:provenance={$_('combat.controls.concentrationHint')}
			onclick={(event) => {
				combat.rollConcentrationSave();
				rescueFocus(event);
			}}
		>
			<DiceIcon size={16} />{signed(combat.concentrationSaveMod)}
		</button>
		<button
			type="button"
			class="owed-skip"
			aria-label={$_('combat.hp.keepConcentrating')}
			use:provenance={$_('combat.hp.keepConcentrating')}
			onclick={(event) => {
				combat.dismissConcentrationSave();
				rescueFocus(event);
			}}
		>
			<Icon name="x" size={14} />
		</button>
		{#if owed.length > 1}
			<button
				type="button"
				class="owed-one-hit"
				onclick={combat.hp.mergeOwedConcentrationSaves}
				use:provenance={$_('combat.controls.concentrationOneHitHint')}
			>
				{$_('combat.controls.concentrationOneHit')}
			</button>
		{/if}
	</div>
{:else if answer}
	<div class="owed-save answered" class:held={answer.held} role="status">
		{@render face(answer.total, answer.held)}
		<span class="owed-said">
			<b>{answer.spell}</b>
			{$_(answer.held ? 'combat.conc.held' : 'combat.conc.lost')}
		</span>
		<span class="owed-dc">{$_('combat.conc.dc')} {answer.dc}</span>
	</div>
{/if}

<style>
	.owed-save {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-1-5) var(--space-2) var(--space-1-5) var(--space-3);
		border: var(--border-thin) solid var(--color-warning);
		border-radius: var(--radius-md);
		background: color-mix(in srgb, var(--color-warning) 12%, var(--color-surface));
		color: var(--color-warning);
		animation: owed-drops 160ms ease-out;
	}
	/* the answer takes the question's own room, so nothing under it moves until it goes */
	.answered {
		min-height: calc(var(--size-8) + 2 * var(--space-1-5) + 2 * var(--border-thin));
		border-color: var(--color-danger);
		background: var(--color-danger-soft);
		animation: none;
	}
	.answered.held {
		border-color: var(--color-good);
		background: var(--color-good-soft);
	}
	/* out from under the hit points it belongs to */
	@keyframes owed-drops {
		from {
			opacity: 0;
			translate: 0 calc(-1 * var(--space-2));
		}
	}
	.owed-said {
		flex: 1 1 5rem;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--font-size-sm);
		color: var(--color-text);
	}
	.owed-said small {
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.owed-dc {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.owed-dc input {
		width: 2.5rem;
		min-height: var(--size-7);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius);
		background: var(--color-surface-2);
		color: var(--color-text);
		font-family: var(--font-mono);
		font-size: var(--font-size-sm);
		text-align: center;
		appearance: textfield;
	}
	.owed-dc input::-webkit-inner-spin-button {
		appearance: none;
	}
	.owed-roll,
	.owed-skip,
	.owed-one-hit {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-1);
		min-height: var(--size-8);
		border-radius: var(--radius);
		font: 600 var(--font-size-sm) var(--font-display);
		cursor: pointer;
	}
	.owed-roll {
		padding: 0 var(--space-3);
		border: 0;
		background: var(--color-accent-deep);
		color: var(--color-accent-text);
	}
	/* the dice glyph fills its small die with the ground it stands on, so the two do not cross */
	.owed-roll :global(path:last-child) {
		fill: var(--color-accent-deep);
	}
	.owed-skip {
		min-width: var(--size-7);
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--color-text-muted);
	}
	.owed-one-hit {
		flex: 1 1 100%;
		border: var(--border-thin) solid var(--color-border-strong);
		background: transparent;
		color: var(--color-text);
	}
	@media (--finger) {
		.owed-dc input,
		.owed-roll,
		.owed-skip,
		.owed-one-hit {
			min-height: var(--size-touch);
		}
		.answered {
			min-height: calc(var(--size-touch) + 2 * var(--space-1-5) + 2 * var(--border-thin));
		}
		.owed-skip {
			min-width: var(--size-touch);
		}
	}
</style>
