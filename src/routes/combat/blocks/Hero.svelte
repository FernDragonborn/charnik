<script lang="ts">
	// Character header: eyebrow (class · species), name, the level/system/proficiency subline with
	// the Level-up button, and the HP panel alongside. Reads the `combat` view-model; character +
	// sheet come in as props.
	import { provenance } from '#lib/actions/provenance.ts';
	import Portrait from '#lib/components/Portrait.svelte';
	import type { Character } from '#lib/character/schema.ts';
	import type { CharacterSheet } from '#lib/character/derive.ts';
	import { combat } from '../combat-view-model.svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { openInBuilder } from '../open-in-builder';
	import { signed } from '#lib/combat/helpers.ts';
	import { systemShortLabel } from '#lib/rules/pipeline.ts';
	import HpPanel from './HpPanel/HpPanel.svelte';
	import OwedSave from './OwedSave.svelte';
	import Exhaustion from './Exhaustion.svelte';
	import { app } from '#lib/stores/app.svelte.ts';

	// inRail: the wide desktop's rail stacks the name over the hit points (COMBAT-RAIL)
	let { c, s, inRail = false }: { c: Character; s: CharacterSheet; inRail?: boolean } = $props();
	const className = $derived(combat.heading.className);
	const speciesName = $derived(combat.heading.speciesName);
	const xp = $derived(combat.experience.progress);
	const number = (n: number) => n.toLocaleString(app.activeLocale);
</script>

<section class="hero" class:in-rail={inRail} data-region>
	<div class="who">
		<!-- shown only when this character HAS one: an empty placeholder on every sheet would be a
		     permanent nag for the many players who never add a picture -->
		{#if c.build.photo}
			<Portrait
				source={{ kind: 'stored', id: c.id, name: c.build.photo }}
				size={72}
				alt={$_('character.portraitOf', { values: { name: c.build.name } })}
			/>
		{/if}
		<div>
			<div class="eyebrow">{className}{speciesName ? ` · ${speciesName}` : ''}</div>
			<h1>{c.build.name}</h1>
			<div class="subline">
				<!-- Levelling up rides the LEVEL itself rather than a button beside it: the number is what a
				     player looks at when they think about levelling, and a separate control had to compete
				     with the line of facts around it for the same attention. -->
				<!-- at the cap the same control edits: there is no other way into a level-20 build -->
				<button
					class="levelup"
					class:due={combat.heading.canLevelUp && xp?.levelDue}
					use:provenance={combat.heading.canLevelUp
						? $_(xp?.levelDue ? 'combat.hero.levelEarned' : 'combat.hero.levelUpTo', {
								values: { level: s.level + 1 },
							})
						: $_('combat.hero.editCharacter')}
					onclick={() => openInBuilder(c, combat.heading.canLevelUp ? 'levelup' : 'edit')}
				>
					{$_('combat.hero.level')}
					<b>{s.level}</b>
				</button>
				· <span class="system-badge">{systemShortLabel(c.system)}</span> · {$_(
					'combat.hero.proficiency',
				)}
				<b>{signed(s.proficiencyBonus)}</b>
				<!-- How this character levels, and — where they count it — their experience. ONE control: it
				     says which way they level, opens the place that changes it, and is where XP is added, so
				     a table that levels by milestone sees one quiet word and nothing else. -->
				·
				<button class="levelup xp" onclick={(e) => combat.openMenu('experience', e)}>
					{#if xp}
						{$_('combat.hero.xp')}
						<b>{number(xp.xp)}</b>
						{#if xp.next !== undefined}/ {number(xp.next)}{/if}
					{:else}
						{$_('combat.hero.milestone')}
					{/if}
				</button>
			</div>
		</div>
	</div>

	<div class="hp-col">
		<HpPanel {c} {s} />
		<Exhaustion {c} />
		<div class="owed-line"><OwedSave /></div>
	</div>
</section>

<style>
	.hero {
		display: grid;
		grid-template-columns: 1fr 1.35fr;
		gap: var(--space-5);
		align-items: end;
		margin-bottom: var(--space-4);
	}
	.hero.in-rail {
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-3);
		margin-bottom: 0;
	}
	/* the hit points take the width; in a narrow rail the exhaustion block goes under them rather
	   than squeezing the amount field out */
	.hero.in-rail .hp-col > :global(:first-child) {
		flex: 1 1 260px;
		min-width: 0;
	}
	.hero.in-rail h1 {
		font-size: var(--font-size-h1);
	}
	/* HP panel (primary) + Exhaustion block (its own component) side by side — read left→right.
	   `wrap` is the narrow-screen fallback: exhaustion drops below HP instead of overflowing. */
	.hp-col {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		align-items: stretch;
	}
	/* a line of its own right under the hit points, and no gap while nothing is owed */
	.owed-line {
		flex: 1 1 100%;
	}
	.owed-line:empty {
		display: none;
	}
	.who {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	.eyebrow {
		font-family: var(--font-mono);
		text-transform: uppercase;
		letter-spacing: var(--tracking-label);
		font-size: var(--font-size-xs);
		color: var(--color-accent-bright);
	}
	h1 {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-2xl);
		line-height: 1.02;
		letter-spacing: -0.02em;
		margin: var(--space-1-5) 0 var(--space-1);
	}
	.subline {
		color: var(--color-text-muted);
		font-size: var(--font-size-body);
	}
	.subline b {
		color: var(--color-resource);
		font-weight: 600;
	}
	/* it reads as the text it replaced — the line says the same words — and marks itself as a control
	   the way every other inline one here does: on hover, and under the keyboard's focus ring */
	.levelup {
		padding: 0;
		border: 0;
		background: transparent;
		font: inherit;
		color: inherit;
		cursor: pointer;
	}
	.levelup:hover b,
	.levelup:focus-visible b,
	.levelup.xp:hover,
	.levelup.xp:focus-visible {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	/* the level has been EARNED and not yet taken: the number wears the accent until it is */
	.levelup.due b {
		color: var(--color-accent-bright);
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.system-badge {
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-sm);
		padding: 1px var(--space-1-5);
	}
	@media (max-width: 640px) {
		.hero {
			grid-template-columns: 1fr;
		}
	}
</style>
