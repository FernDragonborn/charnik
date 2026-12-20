<script lang="ts">
	// The Roster's Tables (`internals/table-link.md` ▸ The screen, T2): a table is sat at AS a character,
	// so the way to one stands under the characters. Join and Host open in place; the seat this app
	// holds is a row with Open and Leave; the tables sat at before are rows with Return.
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { provenance } from '#lib/actions/provenance.ts';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { takeFocus } from '#lib/actions/takeFocus.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { characters, openCharacter } from '#lib/character/store.svelte.ts';
	import { CONNECTION, RELAY_MODE, type RememberedTable } from '#lib/table-link/types.ts';
	import { combat } from '../combat/combat-view-model.svelte';
	import { TABLE_ROLE, table } from './table-view-model.svelte';
	import TableRouteDialog from './TableRouteDialog.svelte';
	import CharacterPicker from './CharacterPicker.svelte';
	import { sitAsOrder } from './sit-as-order';
	import { playFromStart } from '#lib/actions/playFromStart.ts';

	const DOOR = { none: 'none', join: 'join', host: 'host' } as const;
	type Door = (typeof DOOR)[keyof typeof DOOR];

	let door = $state<Door>(DOOR.none);
	let invite = $state('');
	let tableName = $state('');
	let sitAs = $state('');
	/** The first Open on this device asks how players will reach the table (`TableRouteDialog`). */
	let askRoute = $state(false);
	/** A remembered table about to be forgotten, while the person is asked. */
	let confirmForget = $state<RememberedTable | null>(null);

	onMount(() => {
		void table.checkAvailable();
		void table.loadRemembered();
		if (!combat.character) void combat.load();
	});

	const sitters = $derived(
		sitAsOrder(
			characters.roster,
			combat.character?.id ?? null,
			app.recentCharacters,
			app.activeLocale,
		),
	);
	// the open character is chosen until the person picks another
	$effect(() => {
		if (!sitters.some((s) => s.id === sitAs)) sitAs = sitters[0]?.id ?? '';
	});

	/** The relay a table opened here is reached through, as its host — what a person recognises. */
	const relayHost = $derived.by(() => {
		if (app.tableRelay.mode !== RELAY_MODE.custom) return '';
		try {
			return new URL(app.tableRelay.url).host;
		} catch {
			// not a web address yet: shown as typed, and refused by name when the table is opened
			return app.tableRelay.url;
		}
	});
	const seated = $derived(table.role !== TABLE_ROLE.none);
	const canJoin = $derived(!table.busy && !seated && invite.trim() !== '' && sitAs !== '');
	const canHost = $derived(!table.busy && !seated && tableName.trim() !== '');

	const toggle = (to: Door) => (door = door === to ? DOOR.none : to);

	async function join(): Promise<void> {
		if (!canJoin) return;
		// joining publishes the open character, so the one picked is opened first
		if (combat.character?.id !== sitAs) {
			if (!(await openCharacter(sitAs))) return;
			await combat.load();
		}
		await table.join(invite);
		if (table.role !== TABLE_ROLE.none) door = DOOR.none;
	}
	async function host(): Promise<void> {
		await table.host(tableName);
		if (table.role !== TABLE_ROLE.none) door = DOOR.none;
	}
	import TableJoinDialog from './TableJoinDialog.svelte';
</script>

<section class="roster-tables" aria-labelledby="roster-tables-title">
	<div class="tables-head">
		<h2 id="roster-tables-title" class="eyebrow">{$_('table.roster.title')}</h2>
		{#if table.available !== false && !seated}
			<button
				type="button"
				class="btn"
				class:primary={door !== DOOR.host}
				aria-expanded={door === DOOR.join}
				onclick={() => toggle(DOOR.join)}
			>
				<Icon name="log-in" size={14} />{$_('table.join.title')}
			</button>
			{#if table.hosts}
				<button
					type="button"
					class="btn"
					aria-expanded={door === DOOR.host}
					onclick={() => toggle(DOOR.host)}
				>
					{$_('table.host.title')}
				</button>
			{/if}
		{/if}
	</div>

	{#if table.problem}
		<p class="table-problem" role="alert">
			{#if table.problemGap}
				{$_(
					table.problemGap.newer ? 'table.problem.versionGmNewer' : 'table.problem.versionGmOlder',
					{ values: { version: table.problemGap.version } },
				)}
			{:else}
				{$_(`table.problem.${table.problem}`)}
			{/if}
		</p>
	{/if}
	{#if table.joinQuestion.joining}
		<p class="table-busy" role="status">{$_('table.webJoin.joining')}</p>
	{:else if table.busy && !table.joinQuestion.open}
		<p class="table-busy" role="status">{$_('table.busy')}</p>
	{/if}

	{#if table.available === false}
		<p class="muted">{$_('table.webOnly')}</p>
	{/if}

	{#if door === DOOR.join && !seated}
		<div class="table-door-wrap" use:playFromStart>
			<form
				class="table-door"
				aria-label={$_('table.join.title')}
				onsubmit={(e) => {
					e.preventDefault();
					void join();
				}}
			>
				<label class="table-door-field">
					<span>{$_('table.join.invite')}</span>
					<input
						class="text-field table-invite-text"
						autocomplete="off"
						spellcheck="false"
						use:takeFocus
						placeholder={$_('table.join.invitePlaceholder')}
						bind:value={invite}
					/>
				</label>
				<div class="table-door-field">
					<span>{$_('table.join.sitAs')}</span>
					<CharacterPicker bind:value={sitAs} options={sitters} label={$_('table.join.sitAs')} />
				</div>
				<button
					type="submit"
					class="btn primary"
					class:is-blocked={!canJoin}
					aria-disabled={!canJoin}
				>
					{$_('table.join.join')}
				</button>
				<p class="muted">{$_('table.join.next')}</p>
			</form>
		</div>
	{:else if door === DOOR.host && !seated}
		<div class="table-door-wrap" use:playFromStart>
			<form
				class="table-door"
				aria-label={$_('table.host.title')}
				onsubmit={(e) => {
					e.preventDefault();
					if (!canHost) return;
					if (app.tableRelayConfirmed) void host();
					else askRoute = true;
				}}
			>
				<label class="table-door-field">
					<span>{$_('table.host.name')}</span>
					<input
						class="text-field"
						maxlength="40"
						autocomplete="off"
						use:takeFocus
						placeholder={$_('table.host.namePlaceholder')}
						bind:value={tableName}
					/>
				</label>
				<button
					type="submit"
					class="btn primary"
					class:is-blocked={!canHost}
					aria-disabled={!canHost}
				>
					{$_('table.host.open')}
				</button>
				<p class="muted">
					{$_('table.host.relay')}: {$_(`table.host.relayName.${app.tableRelay.mode}`)}{relayHost
						? ` — ${relayHost}`
						: ''}.
					<a href={resolve('settings?tab=table')}>{$_('table.host.changeRelay')}</a>
				</p>
			</form>
		</div>
	{/if}

	{#if seated}
		{@const waiting = table.role === TABLE_ROLE.player && table.connection !== CONNECTION.connected}
		<div class="table-row" class:is-waiting={waiting} aria-live="polite">
			<b>
				{table.role === TABLE_ROLE.gm
					? table.tableName
					: (combat.character?.build.name ?? $_('nav.table'))}
			</b>
			<span class="muted">
				{table.role === TABLE_ROLE.gm
					? $_('table.remembered.as.gm')
					: $_(`table.player.state.${table.connection}`)}
				{#if waiting}<small>{$_('table.player.code')}</small>{/if}
			</span>
			{#if waiting}<em class="table-code">{table.code}</em>{/if}
			<a class="btn" href={resolve('table')}>{$_('table.roster.open')}</a>
			{#if table.role === TABLE_ROLE.player}
				<button type="button" class="btn ghost" onclick={() => void table.leave()}>
					{$_(waiting ? 'table.roster.cancel' : 'table.roster.leave')}
				</button>
			{/if}
		</div>
	{/if}

	{#each table.remembered as kept (kept.table)}
		<div class="table-row is-past">
			<b>{kept.name}</b>
			<span class="muted">{$_(`table.remembered.as.${kept.role}`)}</span>
			<button
				type="button"
				class="btn"
				class:is-blocked={table.busy || seated}
				aria-disabled={table.busy || seated}
				onclick={() => void table.returnTo(kept)}
			>
				{$_('table.remembered.return')}
			</button>
			<button
				type="button"
				class="icon-button"
				class:is-blocked={table.busy}
				aria-disabled={table.busy}
				use:provenance={$_('table.remembered.forget')}
				aria-label={$_('table.remembered.forget')}
				onclick={() => (confirmForget = kept)}
			>
				<Icon name="x" size={12} />
			</button>
		</div>
	{/each}
</section>

{#if confirmForget}
	{@const kept = confirmForget}
	<ConfirmDialog
		ask={$_('table.remembered.forgetAsk')}
		title={kept.name}
		message={$_(`table.remembered.forgetBody.${kept.role}`)}
		confirmLabel={$_('table.remembered.forget')}
		danger
		onConfirm={() => {
			confirmForget = null;
			void table.forget(kept);
		}}
		onCancel={() => (confirmForget = null)}
	/>
{/if}

{#if askRoute}
	<TableRouteDialog
		onOpen={() => {
			askRoute = false;
			app.tableRelayConfirmed = true;
			void host();
		}}
		onCancel={() => (askRoute = false)}
	/>
{/if}

{#if table.joinQuestion.open}
	<TableJoinDialog
		question={table.joinQuestion.open.question}
		name={table.joinQuestion.open.name}
		onAnswer={table.joinQuestion.answer}
	/>
{/if}

<style>
	.roster-tables {
		container-type: inline-size;
		display: grid;
		gap: var(--space-2);
		margin-top: var(--space-6);
		max-width: 760px;
	}
	.tables-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.tables-head .btn {
		gap: var(--space-1-5);
	}
	.tables-head h2 {
		margin: 0 auto 0 0;
	}
	.table-problem,
	.table-busy {
		margin: 0;
		padding: var(--space-2-5) var(--space-3);
		border: var(--border-thin) solid var(--color-warning);
		border-radius: var(--radius);
		color: var(--color-warning);
	}
	.table-busy {
		border-color: var(--color-good);
		color: var(--color-good);
	}
	/* the door opens in place, its height easing in so the rows under it slide (ui.md ▸ A change of
	   height never jumps) */
	.table-door-wrap {
		display: grid;
		animation: door-opens 160ms ease-out;
	}
	@keyframes door-opens {
		from {
			grid-template-rows: 0fr;
			opacity: 0;
		}
		to {
			grid-template-rows: 1fr;
			opacity: 1;
		}
	}
	.table-door {
		min-height: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
		align-items: end;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border: var(--border-thin) solid var(--color-accent);
		border-radius: var(--radius-lg);
		background: var(--color-surface);
	}
	.table-door > p {
		grid-column: 1 / -1;
		margin: 0;
		font-size: var(--font-size-xs);
	}
	.table-door-field {
		display: grid;
		gap: var(--space-1);
		min-width: 0;
	}
	.table-door-field > span {
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.table-door-field input {
		padding: var(--space-2) var(--space-3);
		font-size: var(--font-size-sm);
	}
	.table-invite-text {
		font-family: var(--font-mono);
	}
	@container (max-width: 560px) {
		.table-door {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.table-row {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto auto;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-lg);
		background: var(--color-surface);
	}
	.table-row > span {
		font-size: var(--font-size-sm);
	}
	.table-row small {
		display: block;
		font-size: var(--font-size-xs);
	}
	.table-row.is-past b {
		color: var(--color-text-muted);
	}
	.table-row.is-waiting {
		grid-template-columns: auto minmax(0, 1fr) auto auto auto;
		border-color: var(--color-warning);
	}
	.table-code {
		font-style: normal;
		font-family: var(--font-mono);
		font-size: var(--font-size-xl);
		font-weight: 700;
		letter-spacing: var(--tracking-label);
		color: var(--color-warning);
	}
</style>
