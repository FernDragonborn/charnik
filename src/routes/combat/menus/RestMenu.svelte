<script lang="ts">
	// What a rest asks before it is taken: the hit dice, the choices a rest renews, the slots it returns.
	import { _ } from '#lib/i18n/index.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { localizedName } from '#lib/content/detail.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { sanitizeHtml } from '#lib/content/markdown.ts';
	import { combat } from '../combat-view-model.svelte';

	let { kind }: { kind: 'short' | 'long' } = $props();
</script>

{#snippet restOptions(kind: 'short' | 'long')}
	{#each combat.rests.optionGroups(kind) as group (group.row.id)}
		<label class="field rest-choice">
			<span>{localizedName(group.row, app.activeLocale)}</span>
			<select bind:value={combat.rests.optionPicks[group.row.id]}>
				<option value="">{$_('combat.menu.restKeepCurrent')}</option>
				{#each group.options as option (option.effectiveId)}
					<option value={option.id}>{localizedName(option, app.activeLocale)}</option>
				{/each}
			</select>
		</label>
	{/each}
{/snippet}

{#snippet hitDieRow(row: {
	die: string;
	count: string;
	picked: number;
	canMore: boolean;
	step: (delta: number) => void;
	slot?: boolean;
})}
	<div class="hitdice-row">
		<span class="hitdice-name">{row.die} <small>{row.count}</small></span>
		<div class="hitdice-steppers">
			<button class="pill-btn" disabled={row.picked <= 0} onclick={() => row.step(-1)}>
				<Icon
					name="minus"
					size={12}
					label={$_(row.slot ? 'combat.menu.slotFewer' : 'combat.menu.dieFewer')}
				/>
			</button>
			<span class="hitdice-pick">{row.picked}</span>
			<button class="pill-btn" disabled={!row.canMore} onclick={() => row.step(1)}>
				<Icon
					name="plus"
					size={12}
					label={$_(row.slot ? 'combat.menu.slotMore' : 'combat.menu.dieMore')}
				/>
			</button>
		</div>
	</div>
{/snippet}

{#if kind === 'short'}
	<div class="popup-heading eyebrow" style="border: 0">
		{$_(combat.shortRestMode === 'dice' ? 'combat.menu.shortRestTitle' : 'combat.restKind.short')}
	</div>
	{@render restOptions('short')}
	{#each combat.rests.slotRecoveryGroups as group (group.id)}
		<div class="popup-heading eyebrow">
			{localizedName(group.row, app.activeLocale)}
			· {$_('combat.menu.slotRecoveryBudget', { values: { budget: group.budget } })}
		</div>
		{#each group.slots as slot (slot.level)}
			{@render hitDieRow({
				die: $_('combat.menu.slotRecoveryLevel', { values: { level: slot.level } }),
				count: $_('combat.menu.hitDiceSpent', { values: { count: slot.count } }),
				picked: combat.rests.slotRecoveries[group.id]?.[String(slot.level)] ?? 0,
				canMore: combat.rests.slotRecoveryRoom(group.id, slot.level) > 0,
				step: (delta) => combat.rests.stepSlotRecovery(group.id, slot.level, delta),
				slot: true,
			})}
		{/each}
	{/each}
	{#if combat.shortRestMode === 'dice' && combat.hitDice.length}
		{#each combat.hitDice as h (h.die)}
			{@render hitDieRow({
				die: h.die,
				count: `${h.left}/${h.max}`,
				picked: combat.hdPick[h.die] ?? 0,
				canMore: (combat.hdPick[h.die] ?? 0) < h.left,
				step: (delta) => combat.hdPickInc(h.die, delta),
			})}
		{/each}
		{#if combat.hdPickCount > 0 && combat.rests.shortRestHealing.length}
			<label class="field rest-choice">
				<span>{$_('combat.menu.restHealing')}</span>
				<select bind:value={combat.rests.shortRestHealingPick}>
					<option value="">{$_('combat.menu.restHealingNone')}</option>
					{#each combat.rests.shortRestHealing as { row } (row.effectiveId)}
						<option value={row.id}>{localizedName(row, app.activeLocale)}</option>
					{/each}
				</select>
			</label>
		{/if}
		<p class="note" style="padding: 4px 13px">
			<!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitizeHtml on the same value -->
			{@html sanitizeHtml($_('combat.menu.hitDiceNote'))}
		</p>
		<div class="field" style="padding: 0 13px 4px">
			<button class="submit-btn" onclick={() => combat.commitShortRest()}>
				{combat.hdPickCount
					? $_('combat.menu.takeShortRestSpend', { values: { count: combat.hdPickCount } })
					: $_('combat.menu.takeShortRest')}
			</button>
		</div>
	{:else}
		{#if combat.shortRestMode === 'dice'}
			<p class="note" style="padding: 8px 13px">{$_('combat.menu.noHitDiceNote')}</p>
		{/if}
		<div class="field" style="padding: 0 13px 4px">
			<button class="submit-btn" onclick={() => combat.commitShortRest()}>
				{$_('combat.menu.takeShortRest')}
			</button>
		</div>
	{/if}
{:else}
	{@const rests = combat.rests}
	<div class="popup-heading eyebrow" style="border: 0">
		{$_(rests.longRestAsksWhich ? 'combat.menu.longRestTitle' : 'combat.restKind.long')}
	</div>
	{@render restOptions('long')}
	{#if rests.cantripChoice}
		<label class="field rest-choice">
			<span>{$_('combat.menu.lineageCantrip')}</span>
			<select bind:value={rests.longRestCantrip}>
				{#each rests.cantripChoice.spells as spell (spell.effectiveId)}
					<option value={spell.effectiveId}>{localizedName(spell, app.activeLocale)}</option>
				{/each}
			</select>
		</label>
	{/if}
	{#if rests.longRestAsksWhich}
		{#each rests.hitDice.filter((h) => h.spent > 0) as h (h.die)}
			{@render hitDieRow({
				die: h.die,
				count: $_('combat.menu.hitDiceSpent', { values: { count: h.spent } }),
				picked: rests.hdRecover[h.die] ?? 0,
				canMore:
					(rests.hdRecover[h.die] ?? 0) < h.spent && rests.hdRecoverCount < rests.hdRecoverBudget,
				step: (delta) => rests.hdRecoverInc(h.die, delta),
			})}
		{/each}
		<p class="note" style="padding: 4px 13px">
			{$_('combat.menu.longRestNote', {
				values: { count: rests.hdRecoverCount, budget: rests.hdRecoverBudget },
			})}
		</p>
	{/if}
	<div class="field" style="padding: 0 13px 4px">
		<button class="submit-btn" onclick={rests.commitLongRest}>
			{$_('combat.menu.takeLongRest')}
		</button>
	</div>
{/if}

<style>
	/* --- short-rest Hit-Dice picker --- */
	.hitdice-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		padding: var(--space-1) var(--space-3);
	}
	.hitdice-name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-sm);
	}
	.hitdice-name small {
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
		margin-inline-start: var(--space-1);
	}
	.hitdice-steppers {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.hitdice-pick {
		min-width: var(--size-4-5);
		text-align: center;
		font-family: var(--font-mono);
		font-size: var(--font-size-sm);
		color: var(--color-good);
	}
</style>
