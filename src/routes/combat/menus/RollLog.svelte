<script lang="ts">
	// The roll-log history menu (overlay.kind === 'log'). Reads the shared combat view-model's roll
	// subsystem (combat.journal.log).
	//
	// Each entry is the SAME `RollRow` the toast mounts, not a lookalike (UBUG-20): the log used to
	// print the roller's internal `expr` plus a dimmed "drop d20(N)" line, so the surface you go to
	// precisely to re-read a roll was the worst rendering of the four. One entry = one row = always
	// the full-detail, single-attack model, because every row carries its OWN live controls (amend
	// this d20, reroll this damage) and merging a volley into one card would take them away.
	//
	// A volley is still shown as ONE action: its rows share a bracket instead of each sitting under
	// its own rule. That is the whole use of the group id here — the fact survives a reload, and it
	// costs no second rendering path, because each throw is still its own ordinary row.
	import { combat } from '../combat-view-model.svelte';
	import { playLayout } from '../play-layout.svelte';
	import { rollToastModel } from '#lib/dice/roll-toast.ts';
	import { actionRuns, type RollLogEntry } from '#lib/combat/roll.ts';
	import { isTurnAct, LOG_KIND } from '#lib/character/log-kind.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { localizedName } from '#lib/content/detail.ts';
	import { resourceName } from '#lib/play/resources.ts';
	import RollRow from '#lib/components/RollRow.svelte';
	import { deltaPhrases } from '../delta-text';
	import { deltasBackTo } from '#lib/play/undo.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { table } from '../../table/table-view-model.svelte';
	import TableRequestLine from '../../table/TableRequestLine.svelte';
	import TableRequestAnswers from '../../table/TableRequestAnswers.svelte';

	const actions = $derived(actionRuns(combat.journal.log));
	/** What the GM is waiting on stands above the rolls, with every answer — the tray among them,
	 *  which the playbar has no room to offer. */
	// the queue: every request waiting, oldest first, each with every answer (P12, P35)
	const asked = $derived(table.asks.requests);

	/** An act and what followed from it: the act stays in view, what it led to folds away
	 *  (audit-oct-27 U7) — the delta under the act already says what moved. */
	const isAct = (line: RollLogEntry): boolean => isTurnAct(line.kind ?? LOG_KIND.roll);
	const shownOf = (run: RollLogEntry[]): RollLogEntry[] =>
		run.some(isAct) && run.some((line) => !isAct(line)) ? run.filter(isAct) : run;
	const foldedOf = (run: RollLogEntry[]): RollLogEntry[] =>
		run.some(isAct) ? run.filter((line) => !isAct(line)) : [];

	/** How many acts a take-back to this line reverses; 0 when there is none to take back to it. */
	const actsBackTo = (line: RollLogEntry): number =>
		deltasBackTo(combat.journal.log, line)?.length ?? 0;

	const phrasesOf = (line: RollLogEntry): string[] =>
		line.delta
			? deltaPhrases(line.delta, {
					t: (key, values) => $_(key, { values }),
					resource: (id) => (combat.sheet ? resourceName(combat.sheet, id) : id),
					item: (ref) => {
						const row = combat.graph?.get(ref);
						return row ? localizedName(row, app.activeLocale) : ref;
					},
				})
			: [];
</script>

<div class="log-head"><span class="menu-title eyebrow">{$_('combat.log.rollLog')}</span></div>
{#if asked.length}
	<section class="log-asked system-question" aria-labelledby="log-asked-title">
		<span class="eyebrow" id="log-asked-title"
			>{$_('table.prompt.waiting', { values: { count: asked.length } })}</span
		>
		<p class="log-asked-note">{$_('table.prompt.subtitle')}</p>
		{#each asked as pending (pending.requestId)}
			{@const defended = table.asks.defendedOf(pending.request)}
			<div class="log-asked-one" role="group" aria-label={$_('table.prompt.title')}>
				<p class="log-asked-what">
					<TableRequestLine
						request={pending.request}
						sheetState={(id) => table.asks.stateFor(id)?.label}
					/>{#if defended}
						<span class="log-asked-after"
							>{$_('table.prompt.afterDefenses', { values: { final: defended.final } })}</span
						>{/if}
				</p>
				<div class="log-asked-answers"><TableRequestAnswers {pending} /></div>
			</div>
		{/each}
	</section>
{/if}
<div class="log-scroll">
	{#each actions as run, i (i)}
		<div
			class="log-row"
			class:one-action={run.length > 1}
			class:volley={run.length > 1 && run.every((l) => !l.kind)}
		>
			<!-- how many throws one action made. The bracket alone is too quiet to carry it at this
			     contrast, and "×3" is what a player says out loud about a volley anyway. A run that is
			     an action and what followed from it is not three of anything, so it has no count. -->
			{#if run.length > 1 && run.every((l) => !l.kind)}<span class="action-count eyebrow"
					>×{run.length}</span
				>{/if}
			{#each shownOf(run) as l, j (j)}
				<!-- the log carries the same live controls as the Playbar, on EVERY roll and forever: tap the
			     d20 to apply advantage after the fact, tap a damage pill marked with the reroll icon to reroll it. N2 Savage
			     Attacker's offer is one of those pills — the label comes from the granting feature
			     (combat.savageLabel), never hardcoded — instead of the bar that used to sit under the row,
			     which could not say WHICH damage it meant once a roll has several parts. -->
				<RollRow
					model={rollToastModel(l, $_)}
					onAdvantage={() => combat.journal.amendAdvantage(l)}
					rerollDamage={combat.savageLabel && l === combat.savagePendingEntry
						? {
								attack: 0,
								part: 0,
								label: $_('combat.roll.rerollDamage', { values: { name: combat.savageLabel } }),
								run: combat.savageReroll,
							}
						: undefined}
				/>
				{@const phrases = phrasesOf(l)}
				{@const back = actsBackTo(l)}
				{#if phrases.length || back}
					<div class="delta-line">
						{#if phrases.length}<p class="delta">{phrases.join(' · ')}</p>{/if}
						<!-- any act on the log can be taken back, and an older one takes back everything after
						     it too, newest first (work/ui.md ▸ LOG-REWIND) -->
						{#if back}
							<button
								class="icon-button take-back"
								aria-label={$_('combat.log.takeBack', { values: { count: back } })}
								use:provenance={$_('combat.log.takeBack', { values: { count: back } })}
								onclick={() => combat.takeBackTo(l)}><Icon name="undo-2" size={12} /></button
							>
						{/if}
					</div>
				{/if}
			{/each}
			{#if foldedOf(run).length && shownOf(run).length < run.length}
				<details class="folded">
					<summary>{$_('combat.delta.more', { values: { count: foldedOf(run).length } })}</summary>
					{#each foldedOf(run) as l, j (j)}
						<RollRow model={rollToastModel(l, $_)} />
					{/each}
				</details>
			{/if}
		</div>
	{:else}<p class="note" style="padding: 11px 13px">
			{$_(playLayout.noRollsKey)}
		</p>{/each}
</div>

<style>
	/* --- roll log --- */
	.log-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: var(--space-2-5) var(--space-3) var(--space-1-5);
	}
	/* mono/uppercase/tracking/muted come from the shared .eyebrow primitive; keep only the micro size */
	.log-asked {
		display: flex;
		flex-direction: column;
		gap: var(--space-1-5);
		margin: 0 var(--space-3) var(--space-2);
		padding: var(--space-2) var(--space-2-5);
		border: var(--border-thin) solid var(--color-accent-deep);
		border-radius: var(--radius);
		background: var(--color-accent-soft);
	}
	.log-asked-note {
		margin: 0;
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.log-asked-one + .log-asked-one {
		padding-top: var(--space-1-5);
		border-top: var(--border-thin) solid var(--color-accent-deep);
	}
	.log-asked-after {
		margin-inline-start: var(--space-1-5);
		font-family: inherit;
		font-weight: 400;
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}
	.log-asked-what {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 600;
	}
	.log-asked-answers {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-1-5);
	}
	.delta-line {
		display: flex;
		align-items: flex-start;
		gap: var(--space-1-5);
	}
	.delta-line .delta {
		flex: 1;
	}
	.take-back {
		margin-inline-start: auto;
	}
	.log-head .menu-title {
		font-size: var(--font-size-micro);
	}
	.log-scroll {
		padding: 0 var(--space-1-5) var(--space-1);
	}
	.log-row {
		padding: var(--space-0-5) 0;
		border-top: var(--border-thin) solid var(--color-border);
	}
	/* The log is a history read down a column: each card puts its name beside its boxes instead of
	   over them, and a test's lone box drops the "result" caption a single answer does not need — so a
	   roll is one line high and the column holds several. Anything else the card carries wraps under. */
	.log-row :global(.roll-row:not(.strip, .volley-boxes)) {
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
	}
	.log-row :global(.roll-row:not(.strip, .volley-boxes) > .roll-label) {
		flex: 1 1 6rem;
		padding: var(--space-1-5) var(--space-2);
		/* The label clips for ellipsis, so it must pass the wheel to the log. */
		overscroll-behavior-y: auto;
	}
	.log-row :global(.roll-row:not(.strip, .volley-boxes) > .roll-lanes) {
		gap: var(--space-1);
		padding: var(--space-1) var(--space-1) var(--space-1) 0;
	}
	.log-row :global(.roll-lanes .roll-box) {
		padding: var(--space-1) var(--space-2);
	}
	.log-row :global(.roll-lane > .roll-box:only-child .roll-caption) {
		display: none;
	}
	.log-row:first-child {
		border-top: 0;
	}
	/* one action, several throws (a volley's beams, Extra Attack's strikes). The bracket is what says
	   they happened together — without it a reloaded volley reads as N unrelated rolls, which is the
	   one fact the two-level model exists to state. */
	.log-row.one-action {
		position: relative;
		border-inline-start: var(--border-thick) solid var(--color-border-strong);
		/* wide enough for the ×N badge that sits in this gutter — it is an overlay, so the padding is
		   the only thing keeping it off the first row's label */
		padding-inline-start: var(--space-5);
		margin-inline-start: var(--space-1);
	}
	/* One action says its NAME once. Every throw is still its own row — that is what keeps its own
	   live controls — but printing "Eldritch Blast" above each of them says nothing the bracket and
	   the ×N have not already said, and it pushed the numbers a player is comparing further apart.
	   Decided here rather than with a prop on the row: which throw is a repeat is a fact about the
	   RUN, and the run is the chrome's (`RollRow` ▸ the component's own note). */
	.log-row.volley :global(.roll-row ~ .roll-row .roll-label) {
		display: none;
	}
	.action-count {
		position: absolute;
		inset-inline-start: var(--space-1);
		top: var(--space-2);
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
	}
	.delta {
		margin: 0;
		padding: 0 var(--space-2) var(--space-1);
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
	}
	.folded summary {
		padding: 0 var(--space-2) var(--space-1);
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
		cursor: pointer;
	}
	.note {
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
		margin: 0;
	}
</style>
