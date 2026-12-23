<script lang="ts">
	// Who the character is, as a list of facts with their ways onward — the level into the builder,
	// the advancement into its menu. The name's popover and the phone's Bio ▸ About both show it.
	import type { Character } from '#lib/character/schema.ts';
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { openInBuilder } from '../open-in-builder';
	import { localizedName } from '#lib/content/detail.ts';
	import { signed } from '#lib/combat/helpers.ts';
	import { systemShortLabel } from '#lib/rules/pipeline.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { combat } from '../combat-view-model.svelte';

	let { c, s }: { c: Character; s: CharacterSheet } = $props();

	const xp = $derived(combat.experience.progress);
	const backgroundName = $derived.by(() => {
		const row = c.build.background ? combat.graph?.get(c.build.background) : undefined;
		return row ? localizedName(row, app.activeLocale) : '';
	});
</script>

<dl class="facts">
	<dt>{$_('combat.hero.level')}</dt>
	<dd>
		<button
			class="pill-btn"
			onclick={() => openInBuilder(c, combat.heading.canLevelUp ? 'levelup' : 'edit')}
		>
			{s.level} · {combat.heading.canLevelUp
				? $_(xp?.levelDue ? 'combat.hero.levelEarned' : 'combat.hero.levelUpTo', {
						values: { level: s.level + 1 },
					})
				: $_('combat.hero.editCharacter')}
		</button>
	</dd>
	<dt>{$_('combat.hero.proficiency')}</dt>
	<dd>{signed(s.proficiencyBonus)}</dd>
	{#if combat.heading.speciesName}<dt>{$_('combat.narrow.species')}</dt>
		<dd>{combat.heading.speciesName}</dd>{/if}
	{#if backgroundName}<dt>{$_('combat.narrow.background')}</dt>
		<dd>{backgroundName}</dd>{/if}
	<dt>{$_('combat.narrow.rules')}</dt>
	<dd>{systemShortLabel(c.system)}</dd>
	<dt>{$_('combat.narrow.advancement')}</dt>
	<dd>
		<button class="pill-btn" onclick={(e) => combat.openMenu('experience', e)}>
			{xp ? `${$_('combat.hero.xp')} ${xp.xp}` : $_('combat.hero.milestone')}
		</button>
	</dd>
</dl>

<style>
	.facts {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: var(--space-1-5) var(--space-3);
		margin: 0;
		font-size: var(--font-size-sm);
	}
	.facts dt {
		color: var(--color-text-muted);
	}
	.facts dd {
		margin: 0;
	}
</style>
