<script lang="ts">
	// The ways to pay for this spell: a slot of its level or higher, a pact slot, a pool of its own.
	import { _ } from '#lib/i18n/index.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { poolCastLevel } from '#lib/play/cast-payment.ts';
	import { playLayout, PLAY_LAYOUT } from '../play-layout.svelte';
	import { combat } from '../combat-view-model.svelte';

	let { closeToTrigger }: { closeToTrigger: () => void } = $props();

	const r = $derived(combat.upcastSpell);
</script>

{#if r}
	{@const compact = playLayout.current !== PLAY_LAYOUT.wide}
	<div class="popup-heading eyebrow" style="border: 0">
		{$_('combat.menu.upcastTitle', { values: { name: r.name } })}
		{#if compact}
			<button class="icon-button" onclick={closeToTrigger}>
				<Icon name="x" size={13} label={$_('combat.menu.close')} />
			</button>
		{/if}
	</div>
	<!-- a spell with ONE slot option does not list it (`castableSlots` is empty then), so the
	     implied cast is spelled out here — otherwise a pool would be the only row offered and
	     the ordinary way to cast would have disappeared behind the picker. -->
	{#if !compact && combat.casting.allowsSlots(r) && !combat.castableSlots(r).length}
		<button class="menu-row" onclick={(e) => combat.cast(r, e)}>
			<span class="main">
				{$_('combat.menu.slotLevelBase', { values: { level: r.level } })}
			</span>
		</button>
	{/if}
	{#each combat.castableSlots(r) as lvl (lvl)}
		{@const slot = combat.casting.slotReadings.find((reading) => reading.key === String(lvl))}
		{@const preview = compact ? combat.casting.castReading(r, lvl, $_) : combat.castPreview(r, lvl)}
		<button
			class="menu-row"
			onclick={(e) => {
				closeToTrigger();
				combat.castAtSlot(lvl, e);
			}}
		>
			<span class="main">
				{$_(lvl === r.level ? 'combat.menu.slotLevelBase' : 'combat.menu.slotLevel', {
					values: { level: lvl },
				})}
			</span>
			{#if preview}<span class="meta">{preview}</span>{/if}
			{#if compact && slot}
				<span class="meta">
					{$_('combat.inventory.leftCount', { values: { count: slot.left } })}
				</span>
			{/if}
		</button>
	{/each}
	<!-- a Warlock multiclass pays with either kind of slot (SRD 5.1, Multiclassing ▸ Pact Magic) -->
	{@const pactLevel = combat.casting.castablePact(r)}
	{#if pactLevel !== null}
		<button class="menu-row" onclick={(e) => combat.casting.castWithPact(e)}>
			<span class="main">
				{$_('combat.menu.castFromPact', { values: { level: pactLevel } })}
			</span>
			{#if compact}<span class="meta">
					{combat.casting.castReading(r, pactLevel, $_)}
				</span>{/if}
		</button>
	{/if}
	<!-- FEAT-FREE-CAST: the other way to pay. A pool is offered, never chosen for the player —
	     nothing in the data says which pool a given spell may spend, and the feat's own text,
	     which the player is reading, does. -->
	{#each combat.castablePools(r) as pool (pool.id)}
		{@const level = poolCastLevel(pool, r)}
		<button class="menu-row" onclick={(e) => combat.castFromPool(pool.id, e)}>
			<span class="main">
				{$_('combat.menu.castFromPool', { values: { pool: pool.name } })}
			</span>
			<span class="meta">
				{#if level && level > r.level}
					{$_('combat.menu.slotLevel', { values: { level } })} ·
				{/if}
				{combat.resources.remainingFor(pool.id)}/{pool.max}
			</span>
		</button>
	{/each}
	<p class="note" style="padding: 6px 13px 2px">{$_('combat.menu.upcastNote')}</p>
{/if}
