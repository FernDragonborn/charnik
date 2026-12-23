<script lang="ts">
	// The always-visible "last roll" strip + the way into the roll log. Reads the `combat` view-model
	// singleton (the log lives on the dice tray).
	//
	// It used to print `label + expr + total`, which LOST the roll: on an advantage roll the d20 is
	// not in `expr` (it rides `advantageRoll`), so the chip read "Last · Greataxe +6 = 9" with the die
	// that decided the attack simply absent, and `damage` was ignored entirely — for an attack it
	// showed the to-hit and never the number the player wanted (UBUG-20). It now mounts the same
	// `RollRow` the toast does, so the last roll reads identically wherever you look at it.
	//
	// The row is NOT wrapped in a button: the log cue is its own control. That keeps the roll's own
	// pills free to become controls (UX-3's retroactive advantage) without nesting a button in a
	// button — the constraint that shaped the toast.
	import { provenance } from '#lib/actions/provenance.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import DiceIcon from '#lib/components/DiceIcon.svelte';
	import { combat } from '../combat-view-model.svelte';
	import { rollToastModel, ROLL_LAYOUT } from '#lib/dice/roll-toast.ts';
	import RollRow from '#lib/components/RollRow.svelte';
	import { isTurnAct, LOG_KIND } from '#lib/character/log-kind.ts';
	import { USED_ITEM_NOTICE } from '#lib/play/inventory.ts';
	import { CONCENTRATION_ENDED_LINE, EFFECT_ON_LINE } from '#lib/play/changes.ts';
	import { undoAct } from '#lib/play/undo.ts';
	import { describedPlainProse } from '#lib/content/overrides.svelte.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { CONCENTRATION_ENDED_NOTICE } from '#lib/play/settle.ts';
	import { rollNameOf, sayRollName } from '#lib/combat/roll.ts';
	import { say } from '#lib/util/say.ts';
	import { signed } from '#lib/util/format.ts';
	import { MediaQuery } from 'svelte/reactivity';
	import { NARROW_WINDOW_QUERY } from '#lib/config/narrow-window.ts';
	import { table } from '../../table/table-view-model.svelte';
	import TableRequestLine from '../../table/TableRequestLine.svelte';
	import TableRequestAnswers from '../../table/TableRequestAnswers.svelte';
	import { PLAY_LAYOUT, playLayout } from '../play-layout.svelte';
	import { playFromStart } from '#lib/actions/playFromStart.ts';

	// withDice: the narrow layouts keep the dice tray here, beside the log, since their strip has no
	// room for it (internals/ui.md ▸ A narrow window)
	// logInSight: the wide rail, where the log stands right under the strip — so the strip neither
	// points at the log nor repeats its newest roll, and says only what waits on the player
	let {
		withDice = false,
		phone = false,
		logInSight = false,
	}: { withDice?: boolean; phone?: boolean; logInSight?: boolean } = $props();
	const { openMenu, openDice } = combat;
	const log = $derived(combat.journal.log);
	// the newest thing the player DID: what followed from it, or what was said about it, sits in the log
	const last = $derived(log.find((e) => isTurnAct(e.kind ?? LOG_KIND.roll)));
	// a volley is one action of several lines sharing a group, recorded together and in order: the
	// strip says the whole action, never only its last beam
	const lastAction = $derived(
		last?.group ? log.filter((e) => e.group === last.group) : last ? [last] : [],
	);
	/** The concentration the last act took — a drop to 0 hit points among them: all a
	 *  phone shows of it is a chip gone, and the player has to know what to stop describing. */
	const ENDED_CONCENTRATION: readonly string[] = [
		CONCENTRATION_ENDED_LINE,
		CONCENTRATION_ENDED_NOTICE,
	];
	const lostConcentration = $derived.by(() => {
		const newest = log[0];
		if (!phone || !newest) return undefined;
		return log.find(
			(entry) =>
				(entry === newest || (!!newest.group && entry.group === newest.group)) &&
				ENDED_CONCENTRATION.includes(entry.labelKey ?? ''),
		);
	});
	/** A catalog effect the last act put on — Dodge's Dodging: the phone's line
	 *  says what it gives in its row's own words, whole, with the way back. */
	const putOn = $derived.by(() => {
		const newest = log[0];
		if (!phone || !newest) return undefined;
		const line = log.find(
			(entry) =>
				(entry === newest || (!!newest.group && entry.group === newest.group)) &&
				entry.labelKey === EFFECT_ON_LINE,
		);
		// the line names the effect by its label, a plain string
		const name = line?.labelValues?.name;
		if (typeof name !== 'string') return undefined;
		const effect = combat.character?.play.effects.findLast((e) => e.label === name);
		const row = effect?.source ? combat.graph?.get(effect.source) : undefined;
		const words = row ? describedPlainProse(row, app.activeLocale) : '';
		return line && words ? { name, words, delta: line.delta ?? [] } : undefined;
	});
	const lineNotice = $derived(
		lostConcentration ?? (phone && log[0]?.labelKey === USED_ITEM_NOTICE ? log[0] : undefined),
	);
	// a phone's head has no room for the concentration chip's roll, so the save owed is asked here,
	// under the thumb, until it is rolled or the spell is let go
	const owedSave = $derived(phone && combat.conc ? combat.hp.owedConcentrationSaves[0] : undefined);

	// The live controls on this roll (UX-3). They exist HERE and in the log, never in the toast: a
	// toast expires mid-decision and click-anywhere dismisses it, so it announces and these two act.
	// `savagePendingEntry` is the one roll whose weapon damage can still be rerolled this turn.
	// A GM's request waits HERE on a desktop-wide play screen — beside the sheet the answer depends
	// on, not over it — and the strip widens for it. Narrower, and on every other screen, the dialog
	// asks instead (`TableRequestDialog`).
	const narrow = new MediaQuery(NARROW_WINDOW_QUERY);
	/** The narrow desktop's columns hold the request in a band over the line, at any width they run. */
	const banded = $derived(!phone && playLayout.current === PLAY_LAYOUT.columns);
	// a phone holds it in this strip on every tab, under the thumb (P11): its count opens the queue
	const holds = $derived(!narrow.current || banded || phone);
	$effect(() => {
		table.asks.playbarHolds = holds;
		return () => {
			table.asks.playbarHolds = false;
		};
	});
	const pending = $derived(holds ? table.asks.shown : undefined);
	const waiting = $derived(table.asks.requests.length);
	const defended = $derived(pending ? table.asks.defendedOf(pending.request) : null);

	const rerollDamage = $derived(
		last && combat.savageLabel && last === combat.savagePendingEntry
			? {
					attack: 0,
					part: 0,
					label: $_('combat.roll.rerollDamage', { values: { name: combat.savageLabel } }),
					run: combat.savageReroll,
				}
			: undefined,
	);
</script>

{#snippet requestFace(pending: NonNullable<typeof table.asks.shown>)}
	<!-- keyed by the request: the next one arrives as a new face, so a second press meant for
	     the first cannot answer what replaced it -->
	{#key pending.requestId}
		<div class="request-face" role="group" aria-labelledby="playbar-request-what">
			<div class="request-said">
				<span class="request-who">{$_('table.prompt.title')}</span>
				<span class="request-what" id="playbar-request-what">
					<TableRequestLine
						request={pending.request}
						sheetState={(id) => table.asks.stateFor(id)?.label}
					/>{#if waiting > 1}<span class="count-pill">1 / {waiting}</span>{/if}
				</span>
				{#if defended}
					<span class="request-who">
						{$_(`combat.hp.damagePreview.${defended.bucket}`, {
							values: { raw: defended.raw, final: defended.final },
						})}
					</span>
				{/if}
			</div>
			<div class="request-answers system-question">
				<TableRequestAnswers {pending} withTray={false} />
			</div>
		</div>
	{/key}
{/snippet}

{#snippet phoneRequestFace(pending: NonNullable<typeof table.asks.shown>)}
	{#key pending.requestId}
		<div class="request-face phone-request" role="group" aria-labelledby="playbar-request-what">
			<span class="request-said phone-request-said" id="playbar-request-what">
				<b>{$_('table.prompt.short')}</b> · <TableRequestLine
					request={pending.request}
					sheetState={(id) => table.asks.stateFor(id)?.label}
				/>{#if defended}
					· {$_('table.prompt.afterDefenses', { values: { final: defended.final } })}{/if}
			</span>
			<!-- the queue: every request with every answer, then the log -->
			<button
				type="button"
				class="count-pill phone-request-count"
				aria-label={$_('table.prompt.queue', { values: { count: waiting } })}
				onclick={(e) => openMenu('log', e)}
			>
				{waiting}
			</button>
			<span class="request-answers system-question">
				<TableRequestAnswers {pending} acceptOnly />
			</span>
		</div>
	{/key}
{/snippet}

{#if !logInSight || pending || combat.initiative.shown || putOn || lineNotice}<div
		class="playbar"
		class:phone
		class:banded={pending && banded}
	>
		<!-- said once as it arrives: a live region announces a CHANGE, so it stands here empty before the
	     request does, rather than arriving with its words already in it -->
		<span class="visually-hidden" role="status">
			{#if pending}{$_('table.prompt.title')}: <TableRequestLine
					request={pending.request}
					sheetState={(id) => table.asks.stateFor(id)?.label}
				/>{/if}
		</span>
		{#if pending && banded}
			<!-- the narrow desktop asks in a band over the line, so the last roll and the tray stay in
		     sight while the request waits (internals/table-link.md ▸ A request waits beside the sheet, N2) -->
			<div class="request-band" use:playFromStart>{@render requestFace(pending)}</div>
		{/if}
		<div
			class="last-roll"
			class:empty={!last && !(pending && !banded) && !lineNotice}
			class:asking={!!pending && !banded}
		>
			{#if pending && phone}
				{@render phoneRequestFace(pending)}
			{:else if pending && !banded}
				{@render requestFace(pending)}
			{:else if owedSave && combat.conc}
				<div class="owed-save" use:playFromStart role="group" aria-labelledby="playbar-owed-save">
					<Icon name="target" size={16} />
					<span class="owed-said" id="playbar-owed-save">
						<b>{$_('combat.conc.keep', { values: { spell: combat.conc.label } })}</b>
						· {$_('combat.conc.saveDc', { values: { dc: owedSave.dc } })}
					</span>
					<button type="button" class="owed-drop" onclick={combat.endConcentrationByHand}>
						{$_('combat.conc.drop')}
					</button>
					<button type="button" class="owed-roll" onclick={combat.rollConcentrationSave}>
						{$_('combat.conc.roll', {
							values: { mod: signed(combat.concentrationSaveMod) },
						})}
					</button>
				</div>
			{:else if combat.initiative.shown && combat.sheet}
				{@const initiative = combat.sheet.initiative.value}
				<!-- P30: combat began here and nothing is rolled yet — the strip's own initiative roll, offered -->
				<div class="initiative-offer" role="group" aria-labelledby="playbar-initiative">
					<span class="owed-said" id="playbar-initiative">
						<b>{$_('combat.initiativeOffer.started')}</b> · {$_('combat.roll.initiative')}
					</span>
					<button
						type="button"
						class="owed-roll"
						onclick={(e) =>
							combat.roll(
								{ text: 'Initiative', key: 'combat.roll.initiative' },
								initiative,
								e,
								'initiative',
							)}
					>
						{$_('combat.initiativeOffer.roll', { values: { mod: signed(initiative) } })}
					</button>
				</div>
			{:else if putOn}
				<span class="no-roll put-on" role="status"><b>{putOn.name}</b> · {putOn.words}</span>
				{#if putOn.delta.length}
					<button
						type="button"
						class="icon-button put-on-undo"
						aria-label={$_('combat.undo')}
						onclick={() => {
							const delta = putOn.delta;
							combat.outcomes.act((c) => undoAct(c, { delta }));
						}}
					>
						<Icon name="undo-2" />
					</button>
				{/if}
			{:else if lineNotice}
				<span class="no-roll" role="status">
					{sayRollName(rollNameOf(lineNotice), $_)}
					{#each lineNotice.noteParts ?? [] as part, index (index)}
						· {say(part, $_)}{/each}
				</span>
			{:else if logInSight}
				<!-- the log under the strip already shows the newest roll -->
			{:else if last}
				<RollRow
					model={rollToastModel(lastAction, $_)}
					onAdvantage={lastAction.length > 1
						? undefined
						: () => combat.journal.amendAdvantage(last)}
					{rerollDamage}
					layout={phone ? ROLL_LAYOUT.boxes : ROLL_LAYOUT.strip}
				/>
			{:else}
				<span class="no-roll">{$_(playLayout.noRollsKey)}</span>
			{/if}
			<!-- a phone gives the roll's name the room: the cue is its glyph, a log's and not the tray's
			     dice, so the two presses beside each other are told apart -->
			{#if !logInSight}<button
					class="log-cue first-cue"
					onclick={(e) => openMenu('log', e)}
					aria-label={phone ? $_('combat.log.rollLog') : undefined}
					use:provenance={$_('combat.log.rollLog')}
				>
					<Icon name="scroll-text" size={15} />{#if !phone}
						{$_('combat.log.logCue')}
						<Icon name="chevron-right" size={12} />{/if}
				</button>{/if}
			{#if withDice}
				<button
					class="log-cue"
					class:first-cue={logInSight}
					onclick={openDice}
					aria-label={phone ? $_('combat.controls.diceTray') : undefined}
				>
					<DiceIcon size={15} />{#if !phone}
						{$_('combat.controls.diceTray')}{/if}
				</button>
			{/if}
		</div>
	</div>{/if}

<style>
	/* the cues stand at the strip's end whatever the line before them says, so a thumb finds them in
	   the same place after every roll */
	.first-cue {
		margin-inline-start: auto;
	}
	/* the page puts this in a row beside the turn/time bar, so the strip owns no outer spacing and
	   takes only the width its roll needs (the bar beside it absorbs the rest) */
	.playbar {
		display: flex;
		min-width: 0;
	}
	/* matches the combat bars it sits beside — same surface, same 12px radius, same 56px floor — so
	   the row reads as two halves of one strip rather than two unrelated widgets */
	.last-roll {
		display: flex;
		align-items: stretch;
		min-width: 0;
		max-width: 100%;
		min-height: 56px;
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-md);
		overflow: hidden;
		/* a request: the strip widens for it and takes the asking colour; one glow as it settles,
		   then still. Width moves rather than jumps (ui.md ▸ 23), on the mock's one curve and one
		   length (gm-request-h2-motion.html) */
		--playbar-grow: 320ms;
		--playbar-ease: cubic-bezier(0.2, 0.8, 0.2, 1);
		transition:
			min-width var(--playbar-grow) var(--playbar-ease),
			border-color var(--playbar-grow) var(--playbar-ease),
			background-color var(--playbar-grow) var(--playbar-ease);
	}
	.last-roll.asking {
		min-width: min(34rem, 100%);
		border-color: var(--color-accent-deep);
		background: var(--color-accent-soft);
		animation: playbar-arrival 1.4s ease-out var(--playbar-grow) 1;
	}
	@keyframes playbar-arrival {
		from {
			box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-accent) 15%, transparent);
		}
		to {
			box-shadow: 0 0 0 5px transparent;
		}
	}
	:global(:root[data-motion='reduced']) .last-roll {
		transition: none;
		animation: none;
	}
	.playbar.banded {
		flex-direction: column;
		gap: var(--space-1-5);
	}
	/* amber, and rising from the line it stands on (ui.md ▸ A change of height never jumps) */
	.request-band {
		display: flex;
		min-height: 56px;
		padding-inline-start: var(--space-3);
		border: var(--border-thin) solid var(--color-warning);
		border-radius: var(--radius-md);
		background: color-mix(in srgb, var(--color-warning) 12%, var(--color-surface));
		animation: band-rises 160ms ease-out;
	}
	@keyframes band-rises {
		from {
			opacity: 0;
			translate: 0 var(--space-3);
			min-height: 0;
		}
	}
	.request-face {
		display: flex;
		align-items: center;
		flex: 1;
		min-width: 0;
	}
	.request-said {
		display: flex;
		flex-direction: column;
		justify-content: center;
		flex: 1;
		min-width: 0;
		padding: 0 var(--space-3-5);
	}
	.request-who {
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.request-what {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-md);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.request-answers {
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
		padding: 0 var(--space-2-5);
		border-inline-start: var(--border-thin) solid var(--color-border);
		align-self: stretch;
	}
	/* the strip turns amber and asks; it grows from the foot of the screen (ui.md ▸ A change of
	   height never jumps) */
	.owed-save {
		flex: 1;
		min-width: 0;
		display: flex;
		/* the question keeps a line of its own; the two answers share the one under it */
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
		border-top: var(--border-thin) solid var(--color-warning);
		background: color-mix(in srgb, var(--color-warning) 12%, transparent);
		color: var(--color-warning);
		animation: owed-rises 160ms ease-out;
	}
	@keyframes owed-rises {
		from {
			opacity: 0;
			translate: 0 var(--space-3);
		}
	}
	.owed-save .owed-said {
		flex: 1 1 calc(100% - var(--size-8));
	}
	.owed-save button {
		flex: 1;
	}
	.initiative-offer {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
	}
	.phone-request {
		gap: var(--space-2);
		padding-inline-end: var(--space-2);
	}
	.phone-request-said {
		display: block;
		padding: 0 var(--space-2) 0 var(--space-3);
		font-size: var(--font-size-sm);
		overflow-wrap: anywhere;
	}
	.phone-request-count {
		flex: none;
		min-inline-size: var(--size-touch);
		min-block-size: var(--size-touch);
		cursor: pointer;
	}
	.owed-said {
		flex: 1;
		min-width: 0;
		font-size: var(--font-size-sm);
		color: var(--color-text);
	}
	.owed-drop,
	.owed-roll {
		flex: none;
		min-height: var(--size-touch);
		padding: 0 var(--space-3);
		border-radius: var(--radius-full);
		font: inherit;
		font-size: var(--font-size-sm);
		font-weight: 600;
		cursor: pointer;
	}
	.owed-drop {
		border: var(--border-thin) solid var(--color-border-strong);
		background: transparent;
		color: var(--color-text-muted);
	}
	.owed-roll {
		border: var(--border-thin) solid var(--color-accent);
		background: var(--color-accent);
		color: var(--color-accent-text);
	}
	.no-roll {
		display: flex;
		align-items: center;
		padding: var(--space-2) var(--space-3-5);
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.put-on b {
		color: var(--color-text);
		font-weight: 600;
	}
	.put-on-undo {
		flex: none;
		align-self: center;
		min-width: var(--size-touch);
		min-height: var(--size-touch);
	}
	.log-cue {
		align-self: stretch;
		display: flex;
		align-items: center;
		gap: var(--space-1);
		padding: 0 var(--space-2-5);
		border: 0;
		border-inline-start: var(--border-thin) solid var(--color-border);
		background: var(--color-surface-2);
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
		white-space: nowrap;
		cursor: pointer;
	}
	.log-cue:hover {
		color: var(--color-text);
		background: var(--color-surface);
	}
	/* a phone gives the strip one line: the hint is cut rather than wrapped, the tray is its glyph */
	.phone .last-roll {
		min-height: 0;
	}
	/* the roll's name is a line of its own over the numbers: beside them it had a few letters left */
	.phone :global(.roll-row.strip) {
		flex-wrap: wrap;
	}
	.phone :global(.strip .roll-label) {
		flex-basis: 100%;
		padding-block-end: 0;
	}
	/* the modifier is inside the sum beside it, and the log one tap away spells it out; at 320 it was
	   the part that wrapped under the dice */
	.phone :global(.strip .roll-to-hit .roll-modifier) {
		display: none;
	}
	.phone .no-roll {
		flex: 1;
		min-width: 0;
		display: block;
		align-self: center;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	/* an effect's words are the SRD's and are said whole: a cut rule is a wrong one */
	.phone .no-roll.put-on {
		white-space: normal;
		overflow: visible;
		padding-block: var(--space-1-5);
		line-height: 1.35;
	}
</style>
