<script lang="ts">
	import { rescueFocus } from '#lib/actions/rescueFocus.ts';
	// Combat toolbar: the play-state toggles (Combat / Shield / Concentration), the rest buttons and
	// the Dice-tray opener — the things a player presses every session. Reads the `combat` view-model
	// singleton; the non-null character comes in as a prop so the markup stays terse.
	//
	// Auto-calc is NOT here. It is the escape hatch for a number the engine got wrong, pressed almost
	// never, and it lives on the Effects panel head — beside the layers it drops.
	import Icon from '#lib/components/Icon.svelte';
	import { submitOnEnter } from '#lib/actions/submitOnEnter.ts';
	import type { Character } from '#lib/character/schema.ts';
	import { combat } from '../combat-view-model.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import DiceIcon from '#lib/components/DiceIcon.svelte';
	import { provenance } from '#lib/actions/provenance.ts';
	import { signed } from '#lib/util/format.ts';

	// compact: the narrow layouts' strip (internals/ui.md ▸ A narrow window). Concentration already
	// stands among the top block's chips there, so this chip appears only while a save is owed, and the
	// dice tray sits with the last roll at the bottom instead.
	// phone: the last-roll line under the thumb asks for an owed save there, so this chip stays away
	let {
		c,
		compact = false,
		phone = false,
	}: { c: Character; compact?: boolean; phone?: boolean } = $props();
	const conc = $derived(combat.conc);
	const owed = $derived(combat.hp.owedConcentrationSaves);
	const shield = $derived(combat.inventory.shield);
	const form = $derived(combat.forms.current);
	const { openDice } = combat;
	/** Every toggle's state pill reads the same two words. */
	const state = (on: boolean) => $_(on ? 'combat.controls.on' : 'combat.controls.off');
</script>

<section class="controls" data-region>
	<button
		class="toggle combat-toggle"
		class:on={c.play.inCombat}
		onclick={combat.toggleCombat}
		use:provenance={$_('combat.controls.combatHint')}
	>
		<Icon name="swords" />
		{$_('combat.controls.combat')}
		<span class="toggle-state">{state(c.play.inCombat)}</span>
	</button>
	<!-- shown only when this character carries a shield: the toggle IS that shield's equip button, so
	     with none in the pack it could never do anything, and a button like that says the wrong thing
	     about the sheet (the same rule the Dawn/Dusk buttons follow). -->
	{#if shield}
		<button
			class="toggle"
			class:on={shield.entry.equipped}
			onclick={() => combat.inventory.equip(shield.entry.iid)}
			use:provenance={$_('combat.controls.shieldHint')}
		>
			<Icon name="shield" />
			{$_('combat.controls.shield')}
			<span class="toggle-state">{state(shield.entry.equipped)}</span>
		</button>
	{/if}
	<!-- The chip ROLLS the save; ending the spell on purpose is the ✕ that drops out of it. The two are
	     one press apart on purpose: a miss ends concentration, so the roll is the common act and the
	     deliberate end is the rare one, and it used to be the other way round — a single stray press on
	     this chip killed the spell with nothing to confirm it. -->
	{#if conc && (!compact || (owed.length > 0 && !phone))}
		<span class="conc-chip">
			<button
				class="toggle concentration on"
				onclick={combat.rollConcentrationSave}
				use:provenance={owed.length
					? $_('combat.controls.concentrationOwedHint', {
							values: {
								dc: owed[0]?.dc,
								mod: signed(combat.concentrationSaveMod),
								count: owed.length,
							},
						})
					: $_('combat.controls.concentrationHint')}
			>
				<Icon name="target" />
				{$_('combat.controls.concentration')}
				<span class="toggle-state">{conc.label}</span>
				<!-- one mark per save owed, oldest first: two hits before a roll are two saves -->
				{#each owed as save, index (index)}
					<span class="toggle-state owed">
						{$_('combat.controls.concentrationDc', { values: { dc: save.dc } })}
					</span>
				{/each}
			</button>
			<span
				class="conc-drop"
				use:submitOnEnter={owed[0] ? combat.rollConcentrationSave : undefined}
			>
				{#if owed[0]}
					<!-- suggested, and the table's to overrule -->
					<input
						class="conc-dc"
						type="number"
						min="1"
						bind:value={owed[0].dc}
						aria-label={$_('combat.hp.concentrationDc')}
					/>
					<!-- Skip before One hit: One hit goes when one save is left, and what goes must be to the
					     RIGHT of the button being pressed again, or the next press lands on the wrong one -->
					<button
						class="conc-act"
						onclick={combat.dismissConcentrationSave}
						use:provenance={$_('combat.hp.keepConcentrating')}
					>
						{$_('combat.controls.concentrationSkip')}
					</button>
					{#if owed.length > 1}
						<button
							class="conc-act"
							onclick={combat.hp.mergeOwedConcentrationSaves}
							use:provenance={$_('combat.controls.concentrationOneHitHint')}
						>
							{$_('combat.controls.concentrationOneHit')}
						</button>
					{/if}
				{/if}
				<button
					class="conc-end"
					onclick={(event) => {
						combat.endConcentrationByHand();
						rescueFocus(event);
					}}
					use:provenance={$_('combat.hp.endConcentration', { values: { spell: conc.label } })}
					aria-label={$_('combat.hp.endConcentration', { values: { spell: conc.label } })}
				>
					<Icon name="x" size={12} />
				</button>
			</span>
		</span>
	{/if}
	<!-- The form the character is in. The chip only SAYS it; leaving the form is the ✕ that drops out
	     of it, the same step away the concentration chip keeps its own end — a form is a use spent,
	     and one stray press must not undo it. -->
	{#if form}
		<span class="conc-chip">
			<span
				class="toggle on form"
				use:provenance={form.hpBefore === undefined
					? $_('combat.controls.formHint')
					: $_('combat.controls.formHintOwnHp', { values: { hp: form.hpBefore } })}
			>
				<Icon name="paw-print" />
				{$_('combat.controls.form')}
				<span class="toggle-state">{form.name}</span>
			</span>
			<span class="conc-drop">
				<button
					class="conc-end"
					onclick={combat.forms.revert}
					use:provenance={$_('combat.controls.formLeave', { values: { name: form.name } })}
					aria-label={$_('combat.controls.formLeave', { values: { name: form.name } })}
				>
					<Icon name="x" size={12} />
				</button>
			</span>
		</span>
		<!-- A table ruling the text and common play disagree on, so both are offered and neither is
		     chosen for the player: by the text a form leaves the species' traits behind. -->
		{#if combat.forms.shedsSpecies}
			<button
				class="toggle"
				class:on={combat.forms.speciesKept}
				aria-pressed={combat.forms.speciesKept}
				onclick={combat.forms.toggleSpecies}
				use:provenance={$_('combat.controls.formSpeciesHint')}
			>
				{$_('combat.controls.formSpecies')}
				<span class="toggle-state">
					{$_(
						combat.forms.speciesKept
							? 'combat.controls.formSpeciesKept'
							: 'combat.controls.formSpeciesShed',
					)}
				</span>
			</button>
		{/if}
	{/if}
	<span class="spacer"></span>
	<!-- a narrow strip gives its room to the turn in a fight, and nobody rests mid-fight -->
	{#if !(compact && c.play.inCombat)}<button
			class="toggle rest"
			onclick={(e) => combat.startShortRest(e)}
			use:provenance={$_(
				combat.shortRestMode === 'half'
					? 'combat.controls.shortHintHalf'
					: 'combat.controls.shortHintDice',
			)}
		>
			<Icon name="flame-kindling" />
			{$_('combat.controls.short')}
		</button>
		<button
			class="toggle rest"
			onclick={(e) => combat.rests.startLongRest(e)}
			use:provenance={$_('combat.controls.longHint')}
		>
			<Icon name="tent" />
			{$_('combat.controls.long')}
		</button>{/if}
	{#if !compact}
		<button class="toggle dice" onclick={openDice}>
			<DiceIcon />
			{$_('combat.controls.diceTray')}
		</button>
	{/if}
</section>

<style>
	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin-bottom: var(--space-3-5);
	}
	.toggle {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-xs);
		padding: var(--space-1-5) var(--space-3);
		border-radius: var(--radius-full);
		cursor: pointer;
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border);
		color: var(--color-text-muted);
	}
	.toggle .toggle-state {
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-sm);
		padding: 1px var(--space-1-5);
		color: inherit;
	}
	.toggle.on {
		background: var(--color-resource-soft);
		border-color: var(--color-resource);
		color: var(--color-resource);
	}
	.toggle.on .toggle-state {
		border-color: var(--color-resource);
	}
	/* The ✕ stands ABOVE the chip, because the chip's own tooltip opens under it and would cover a row
	   hung there. It is a descendant of the chip, so the pointer crossing the gap never leaves the
	   hover — the gap is this wrapper's own padding, not empty page. */
	.conc-chip {
		position: relative;
		display: inline-flex;
	}
	.conc-drop {
		position: absolute;
		inset-inline: 0;
		bottom: 100%;
		padding-bottom: var(--space-1);
		display: flex;
		/* pinned to the chip's START, not centred on it: Skip shortens the chip by one DC mark, and a
		   centred row would slide out from under the pointer that is pressing it again */
		justify-content: flex-start;
		align-items: center;
		gap: var(--space-1);
		opacity: 0;
		/* not `visibility`, which would take it out of the tab order — the keyboard reaches it and the
		   rule below is what reveals it. */
		pointer-events: none;
		transition: opacity 120ms ease;
		z-index: 2;
	}
	/* `:focus-visible`, never `:focus-within`: a mouse CLICK leaves focus on the chip, so focus-within
	   kept the ✕ standing open after the pointer had long gone — until you clicked something else. The
	   keyboard still needs it, and only the keyboard does. */
	.conc-chip:hover .conc-drop,
	.conc-chip:has(:focus-visible) .conc-drop {
		opacity: 1;
		pointer-events: auto;
	}
	/* Neutral at rest and red only under the pointer: the chip it hangs from is already accent-red, so
	   a red ✕ beside it reads as more of the same chip rather than as the thing that ENDS it. */
	.conc-end {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: var(--size-6);
		height: var(--size-6);
		border-radius: var(--radius-full);
		cursor: pointer;
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border-strong);
		color: var(--color-text-muted);
	}
	.conc-end:hover,
	.conc-end:focus-visible {
		background: var(--color-danger-soft);
		border-color: var(--color-danger);
		color: var(--color-danger);
	}
	.toggle.concentration.on {
		background: var(--color-accent-soft);
		border-color: var(--color-accent);
		color: var(--color-accent-bright);
	}
	.toggle.concentration.on .toggle-state {
		border-color: var(--color-accent);
		color: var(--color-accent-bright);
	}
	/* an owed save is the one FILLED mark on the chip: it is what the next press answers */
	.toggle.concentration.on .toggle-state.owed {
		background: var(--color-accent);
		color: var(--color-accent-text);
	}
	.conc-dc {
		width: calc(1.5 * var(--space-8));
		text-align: center;
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-sm);
		color: var(--color-text);
		padding: var(--space-1);
	}
	.conc-act {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-xs);
		white-space: nowrap;
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-full);
		cursor: pointer;
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border-strong);
		color: var(--color-text-muted);
	}
	.conc-act:hover,
	.conc-act:focus-visible {
		color: var(--color-text);
		border-color: var(--color-text-muted);
	}
	/* a chip that is not a button: it states the form, and the control hangs under it */
	.toggle.form {
		cursor: default;
	}
	.toggle.dice {
		background: var(--color-accent-deep);
		border-color: var(--color-accent-deep);
		color: var(--color-accent-text);
		font-size: var(--font-size-sm);
	}
	/* Combat mode = gold when tracking (own class: `combat` collides with the stat-grid section) */
	.toggle.combat-toggle.on {
		background: var(--color-resource-soft);
		border-color: var(--color-resource);
		color: var(--color-resource);
	}
	.toggle.combat-toggle.on .toggle-state {
		border-color: var(--color-resource);
	}
	.controls .spacer {
		flex: 1 1 auto;
		min-width: 8px;
	}
	.toggle.rest {
		font-size: var(--font-size-xs);
	}
	/* colored pill buttons keep their semantic colour but brighten on hover */
	.toggle:hover {
		filter: brightness(1.14);
	}
</style>
