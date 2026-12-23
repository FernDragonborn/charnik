<script lang="ts">
	// Skills panel body: two columns of skills grouped by governing ability; each row rolls the check
	// and shows proficiency tier (none / partial / proficient / expertise) + provenance on hover.
	import { SKILL_ABILITY, type SkillId, type CharacterSheet } from '#lib/character/derive.ts';
	import { TABLE_CHOSEN_ABILITY, toolCheck } from '#lib/character/derive-stats.ts';
	import type { Ability } from '#lib/rules/core.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { combat } from '../../combat-view-model.svelte';
	import { why, signed, titleCase, ABIL } from '#lib/combat/helpers.ts';
	import { skillRoll } from '#lib/combat/sheet-roll-specs.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { contextAct } from '#lib/actions/contextAct.ts';
	import { MINE_KIND } from '#lib/combat/mine.ts';
	import Icon from '#lib/components/Icon.svelte';

	let {
		s,
		touchMenu = false,
		only,
	}: {
		s: CharacterSheet;
		touchMenu?: boolean;
		/** Mine's skills, in Mine's order: those rows alone, with no ability columns around them. */
		only?: readonly string[];
	} = $props();
	const { roll } = combat;
	const onlySkills = $derived(
		(only ?? []).flatMap((id) =>
			(Object.keys(SKILL_ABILITY) as SkillId[]).filter((skill) => skill === id),
		),
	);

	/** A skill's row menu: what its number is made of, and the check rolled with a swing. */
	const skillMenu = (skill: SkillId, e: Event) => {
		const sk = s.skills[skill];
		if (!sk) return;
		const check = skillRoll(skill, s);
		combat.menus.openRowMenu(
			{
				title: $_(`skillName.${skill}`, { default: titleCase(skill) }),
				why: why(sk, $_),
				roll: (swing) => combat.rollSwung(check.name, check.mod, swing, check.target),
				opensInTray: true,
				pin: combat.mine.pinFor(MINE_KIND.skill, skill),
			},
			e,
		);
	};

	// Which ability a 5e tool check swings with is the table's call, not ours (`derive-stats.ts` ▸
	// TABLE_CHOSEN_ABILITY), so the row asks — and remembers the answer for as long as the sheet is
	// open. It is deliberately NOT saved on the character: the same kit carves with STR and forges
	// with DEX, and a stored ability would be this app deciding one of them is the real one.
	let pickedAbility = $state<Record<string, Ability>>({});
	const abilityFor = (tool: { id: string; ability: Ability | typeof TABLE_CHOSEN_ABILITY }) =>
		tool.ability === TABLE_CHOSEN_ABILITY ? pickedAbility[tool.id] : tool.ability;
	// friendly label per proficiency tier (the dot's own hover; the row hover keeps the full why())
	// catalog KEYS, not words — the dot's hover reads in the player's language
	const PROF_LABEL = {
		none: 'combat.skills.profNone',
		partial: 'combat.skills.profPartial',
		proficient: 'combat.skills.profProficient',
		expertise: 'combat.skills.profExpertise',
	} as const;
</script>

{#snippet skillRow(skill: SkillId)}
	{@const sk = s.skills[skill]}
	{#if sk}
		<button
			class="skill-row"
			data-row-tray
			use:provenance={why(sk, $_)}
			use:contextAct={{ open: (e) => skillMenu(skill, e), touch: touchMenu }}
			onclick={(e) => {
				const check = skillRoll(skill, s);
				roll(check.name, check.mod, e, check.target);
			}}
		>
			<i
				class="prof-dot"
				class:on={sk.prof === 'proficient' || sk.prof === 'expertise'}
				class:partial={sk.prof === 'partial'}
				class:expertise={sk.prof === 'expertise'}
				title={$_(PROF_LABEL[sk.prof])}
			></i>
			<!-- the dot is a mark, and a mark with only a `title` says nothing to a screen reader;
				     an untrained skill says nothing either way, eighteen times over -->
			{#if sk.prof !== 'none'}<span class="visually-hidden">{$_(PROF_LABEL[sk.prof])}</span>{/if}
			<span class="skill-name">{$_(`skillName.${skill}`, { default: titleCase(skill) })}</span>
			{#if combat.mine.isPinned(MINE_KIND.skill, skill)}<span class="skill-pinned">
					<Icon name="star" size={11} fill="currentColor" /><span class="visually-hidden">
						{$_('combat.mine.pinned')}
					</span>
				</span>{/if}
			<b class="skill-mod">{signed(sk.value)}</b>
		</button>
	{/if}
{/snippet}

{#if only}
	<div class="skill-only">
		{#each onlySkills as skill (skill)}{@render skillRow(skill)}{/each}
	</div>
{:else}
	<div class="sklgrid">
		{#each ABIL as ab (ab)}
			{@const list = (Object.keys(SKILL_ABILITY) as SkillId[]).filter(
				(k) => SKILL_ABILITY[k] === ab,
			)}
			{#if list.length}
				<div class="category-block">
					<div class="ability-heading">{$_(`abilityName.${ab}`)}</div>
					{#each list as skill (skill)}
						{@const sk = s.skills[skill]}
						{#if sk}
							{@render skillRow(skill)}
						{/if}
					{/each}
				</div>
			{/if}
		{/each}
	</div>
{/if}

{#if s.tools.length && !only}
	<div class="category-block tools">
		<div class="ability-heading">{$_('combat.skills.tools')}</div>
		{#each s.tools as tool (tool.id)}
			{@const ab = abilityFor(tool)}
			{@const check = ab ? toolCheck(s.abilities[ab].check, s.proficiencyBonus) : undefined}
			<div class="skill-row tool-row">
				<i class="prof-dot on"></i>
				<span class="skill-name">{tool.name}</span>
				{#if tool.ability === TABLE_CHOSEN_ABILITY}
					<!-- labelled by the tool's own name, so a screen reader hears which kit it belongs to -->
					<select
						class="ability-pick"
						aria-label={$_('combat.skills.toolAbility', { values: { name: tool.name } })}
						value={ab ?? ''}
						onchange={(e) => (pickedAbility[tool.id] = e.currentTarget.value as Ability)}
					>
						<option value="" disabled>{$_('combat.skills.toolAbilityAsk')}</option>
						{#each ABIL as a (a)}
							<option value={a}>{$_(`abilityShort.${a}`, { default: a.toUpperCase() })}</option>
						{/each}
					</select>
				{/if}
				{#if check}
					<button
						class="tool-roll"
						use:provenance={why(check, $_)}
						onclick={(e) =>
							roll({ text: tool.name }, check.value, e, {
								key: `check.${ab}`,
								// RAW Reliable Talent floors "an ability check that lets you add your
								// proficiency bonus" — a tool check is one, so it carries the same scope a
								// proficient skill does
								scopes: new Set(['proficient']),
							})}
					>
						<b class="skill-mod">{signed(check.value)}</b>
					</button>
				{/if}
			</div>
		{/each}
	</div>
{/if}

<style>
	/* in Mine and among its own ability's skills alike: the star says the row is in Mine */
	.skill-pinned {
		color: var(--color-resource);
	}
	.skill-only {
		display: flex;
		flex-direction: column;
	}
	.sklgrid {
		/* two at most, one where a name and its number would not fit half the panel */
		columns: 2 6rem;
		column-gap: var(--space-4);
		column-rule: var(--border-thin) solid var(--color-border);
	}
	.category-block {
		break-inside: avoid;
		margin-bottom: var(--space-1-5);
	}
	/* spacing BETWEEN groups: the last one's would sit on top of the card's own padding */
	.category-block:last-child {
		margin-bottom: 0;
	}
	.ability-heading {
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-text-muted);
		padding: var(--space-1-5) 0 var(--space-1);
	}
	.skill-row {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius);
		break-inside: avoid;
		cursor: pointer;
		font-size: var(--font-size-sm);
		width: 100%;
		background: transparent;
		border: 0;
		color: var(--color-text);
		text-align: start;
	}
	@media (--finger) {
		.skill-row {
			min-block-size: var(--size-9);
		}
	}

	.skill-row:hover {
		background: var(--color-surface-2);
	}
	.skill-row .prof-dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		border: var(--border-medium) solid var(--color-border-strong);
		flex: none;
	}
	.skill-row .prof-dot.on {
		background: var(--color-resource);
		border-color: var(--color-resource);
	}
	/* partial proficiency (Jack of All Trades) = a faded fill, between empty and proficient */
	.skill-row .prof-dot.partial {
		background: color-mix(in srgb, var(--color-resource) 45%, transparent);
		border-color: var(--color-resource);
	}
	/* expertise = a ringed dot (double proficiency) */
	.skill-row .prof-dot.expertise {
		box-shadow:
			0 0 0 2px var(--color-surface),
			0 0 0 3.5px var(--color-resource);
	}
	.skill-row .skill-name {
		flex: 1;
	}
	.skill-row .skill-mod {
		font-family: var(--font-display);
		font-weight: 700;
	}
	/* the tools list sits UNDER the two skill columns rather than inside them: it is one group and
	   a column break through it would read as two */
	.tools {
		border-top: var(--border-thin) solid var(--color-border);
	}
	.tool-row {
		cursor: default;
	}
	.tool-row:hover {
		background: transparent;
	}
	.ability-pick {
		font-size: var(--font-size-xs);
		background: var(--color-surface-2);
		color: var(--color-text);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius);
		padding: 0 var(--space-1);
	}
	.tool-roll {
		background: transparent;
		border: 0;
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius);
		color: var(--color-text);
		cursor: pointer;
	}
	.tool-roll:hover {
		background: var(--color-surface-2);
	}
</style>
