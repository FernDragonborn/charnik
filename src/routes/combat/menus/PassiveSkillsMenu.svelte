<script lang="ts">
	// Which passive skills stand on the sheet.
	import { _ } from '#lib/i18n/index.ts';
	import EyeIcon from '#lib/components/EyeIcon.svelte';
	import { SKILL_ABILITY, type SkillId } from '#lib/character/derive.ts';
	import { titleCase, ABIL } from '#lib/combat/helpers.ts';
	import MenuHeading from './MenuHeading.svelte';
	import { combat } from '../combat-view-model.svelte';

	const passiveSkills = $derived(combat.passive.passiveSkills);
	const { togglePassive } = combat.passive;
</script>

<MenuHeading onclose={() => (combat.overlay = null)}>
	{$_('combat.menu.passiveSenses')}<EyeIcon on={true} />{$_('combat.menu.legendShown')}
</MenuHeading>
<div class="pin-wrap">
	{#each ABIL as ab (ab)}
		{@const list = (Object.keys(SKILL_ABILITY) as SkillId[]).filter((k) => SKILL_ABILITY[k] === ab)}
		{#if list.length}
			<div class="category-block">
				<div class="section eyebrow">{$_(`abilityName.${ab}`)}</div>
				{#each list as skill (skill)}
					<button class="menu-row" onclick={() => togglePassive(skill)}>
						<span class="passive-eye" class:on={passiveSkills.includes(skill)}>
							<EyeIcon on={passiveSkills.includes(skill)} />
						</span><span class="skill-name">
							{$_(`skillName.${skill}`, { default: titleCase(skill) })}
						</span>
					</button>
				{/each}
			</div>
		{/if}
	{/each}
</div>

<style>
	/* --- pin skills (two-column) --- */
	.pin-wrap {
		column-count: 2;
		column-gap: var(--space-3-5);
		column-rule: var(--border-thin) solid var(--color-border);
		padding: var(--space-1-5);
	}
	.pin-wrap .category-block {
		break-inside: avoid;
	}
	.pin-wrap .section {
		padding: var(--space-1-5) var(--space-1-5) var(--space-0-5);
	}
	.pin-wrap .menu-row .skill-name {
		font-size: var(--font-size-sm);
	}
</style>
