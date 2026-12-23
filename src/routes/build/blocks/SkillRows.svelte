<script lang="ts">
	// The skill list, grouped by governing ability — ONE component, used both on the sheet (two
	// columns) and in the inspector's skills pane (one column, with the counters above it). A row is
	// the toggle: click it to train the skill, click its dot to double proficiency. Background-granted
	// skills are locked on, because a background does not ask.
	import { _ } from '#lib/i18n/index.ts';
	import { build } from '../build-view-model.svelte';
	import { skillLabel } from '../rows';
	import { SKILL_ABILITY, type SkillId } from '#lib/character/skills.ts';
	import { ABILITIES } from '#lib/character/schema.ts';
	import { signed } from '#lib/util/format.ts';
	import { why, whyPassive } from '#lib/combat/provenance-text.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { rowGrid } from '#lib/actions/rowGrid.ts';
	const b = build;

	let { columns = 2 }: { columns?: number } = $props();

	const SKILLS = Object.keys(SKILL_ABILITY) as SkillId[];
	const groups = ABILITIES.map((ab) => ({
		ab,
		skills: SKILLS.filter((s) => SKILL_ABILITY[s] === ab),
	})).filter((g) => g.skills.length);
</script>

<!-- one Tab stop: ↑/↓ walk the skills, ←/→ a skill's toggle, expertise and the two numbers that
     explain themselves (the keyboard standard) -->
<div class="skills" style:columns use:rowGrid={'.skill'}>
	{#each groups as g (g.ab)}
		<div class="group">
			<div class="sectlab"><span>{g.ab}</span></div>
			{#each g.skills as skill (skill)}
				{@const auto = b.skillPicks.autoSkills.includes(skill)}
				{@const picked = b.skillPicks.activeSkills.includes(skill)}
				{@const comp = b.sheet?.skills[skill]}
				{@const granted = b.skillPicks.grantedByFeature(skill)}
				{@const on = auto || granted || picked}
				{@const pickable = b.skillPicks.pickable(skill)}
				{@const expert = b.draft.expertise.includes(skill)}
				{@const pas = b.sheet?.passives[skill]}
				{@const lockedBy = auto
					? $_('build.skills.fromBackgroundHint')
					: granted
						? $_('build.skills.fromFeatureHint')
						: ''}
				<div class="skill" class:on class:dim={!on && !pickable}>
					<!-- a row locked ON is `aria-disabled`, never `disabled`: it has a reason to give, and
					     only a control that takes hover and focus can give it (ui.md ▸ rule 10). A skill
					     off the class list has no sentence of its own, so it stays out of the tab ring. -->
					<button
						class="name"
						disabled={!on && !pickable}
						aria-disabled={lockedBy ? true : undefined}
						use:provenance={lockedBy}
						onclick={() => b.skillPicks.toggleSkill(skill)}
					>
						<i class="dot" class:prof={on} class:expert class:partial={comp?.prof === 'partial'}
						></i>
						<span>{skillLabel(skill, $_)}</span>
					</button>
					{#if b.skillPicks.expertiseOffered(skill)}
						<button
							class="x2"
							class:on={expert}
							aria-pressed={expert}
							use:provenance={$_('build.skills.expertiseHint')}
							onclick={() => b.skillPicks.toggleExpertise(skill)}
						>
							×2
						</button>
					{/if}
					<b class="val" use:provenance={comp ? why(comp, $_) : ''}>
						{comp ? signed(comp.value) : ''}
					</b>
					<!-- every skill has a passive score, not just the three the old card listed (derive.ts
					     `passives` is keyed by SkillId) — so it reads here, next to the check it belongs to,
					     instead of in a separate card that could only ever show three of them. -->
					{#if pas}<span class="passive" use:provenance={whyPassive(pas, skill, $_)}>
							{pas.value}
						</span>{/if}
				</div>
			{/each}
		</div>
	{/each}
</div>

<style>
	.skills {
		column-gap: var(--space-4-25);
		column-rule: var(--border-thin) solid var(--color-border);
	}
	.group {
		break-inside: avoid;
		margin-bottom: var(--space-2);
	}
	.group .sectlab {
		margin-bottom: var(--space-0-5);
	}
	.skill {
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
		break-inside: avoid;
		border-radius: var(--radius-sm);
	}
	.skill.dim {
		opacity: 0.4;
	}
	.name {
		all: unset;
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-1) var(--space-1-5);
		border-radius: var(--radius-sm);
		font-size: var(--font-size-sm);
		cursor: pointer;
	}
	.name:hover:not(:disabled, [aria-disabled='true']) {
		background: var(--color-surface-2);
	}
	.name:disabled,
	.name[aria-disabled='true'] {
		cursor: default;
	}
	.name:focus-visible {
		outline: var(--focus-ring);
		outline-offset: -2px;
	}
	.dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		border: var(--border-medium) solid var(--color-border-strong);
		flex: none;
		display: block;
	}
	.dot.prof {
		border-color: var(--color-resource);
		background: var(--color-resource);
	}
	/* partial proficiency (Jack of All Trades) = a faded fill, between empty and proficient — the same
	   reading as the play sheet's own dot, so one tier looks like one tier in both views */
	.dot.partial {
		background: color-mix(in srgb, var(--color-resource) 45%, transparent);
		border-color: var(--color-resource);
	}
	.dot.expert {
		box-shadow: 0 0 0 2px var(--color-resource-soft);
		border-color: var(--color-good);
		background: var(--color-good);
	}
	.x2 {
		all: unset;
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		font-weight: 700;
		padding: 1px var(--space-1);
		border-radius: var(--radius-full);
		border: var(--border-thin) solid var(--color-border);
		color: var(--color-text-muted);
		cursor: pointer;
	}
	.x2:hover {
		border-color: var(--color-border-strong);
	}
	.x2.on {
		border-color: var(--color-good);
		color: var(--color-good);
		background: var(--color-good-soft);
	}
	.x2:focus-visible {
		outline: var(--focus-ring);
		outline-offset: 1px;
	}
	.val {
		flex: none;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-sm);
		min-width: var(--size-6-5);
		text-align: end;
		color: var(--color-text-muted);
	}
	.skill.on .val {
		color: var(--color-text);
	}
	/* the passive score: quieter than the check, because it is what happens without rolling */
	.passive {
		flex: none;
		min-width: var(--size-5);
		text-align: end;
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
		border-inline-start: var(--border-thin) solid var(--color-border);
		padding-inline-start: var(--space-1-5);
	}
	.skill.on .passive {
		color: var(--color-resource);
	}
</style>
