<script module lang="ts">
	import type { CharacterSheet } from '#lib/character/derive.ts';

	/** Whether the strip would draw anything — a host that puts a box and a heading around it must
	 *  not draw them around nothing. */
	export function hasDefenseChips(sheet: CharacterSheet): boolean {
		const { resist, immune, vulnerable } = sheet.damageSensitivities;
		return (
			resist.length + immune.length + vulnerable.length > 0 ||
			sheet.conditionImmunities.length > 0 ||
			sheet.qualifiedDefenses.length > 0 ||
			sheet.incomingAttacks.length > 0 ||
			Object.values(sheet.senses).some((sense) => sense.value > 0)
		);
	}
</script>

<script lang="ts">
	// What is true of this character's BODY. The play sheet and the builder ask the same question, so
	// both render this and neither can know a kind the other lacks.
	//
	// Every statement reads CASE first, EFFECT after ("Against spells advantage"), so two statements
	// that share an effect start with what tells them apart. A circled plus or minus says whether it is
	// good or bad news for this character, and colour only repeats it: advantage and disadvantage stay
	// the game's words, because on a die somebody else rolls the word and the news point opposite ways.
	//
	// Whose die it is decides WHERE a statement stands. The zone at the head gathers being hit — the
	// Armor Class, its case bonuses and what an attacker rolls at you — and the rows under it hold the
	// rest. A group names what moves, so a pack's own qualified target gets a row without this file
	// hearing about it.
	//
	// It renders the groups and nothing around them. Whoever mounts it owns the box, the heading, and
	// the `container-type` the label-above-items rule below measures against.
	import { _ } from '#lib/i18n/index.ts';
	import type { ContentGraph } from '#lib/content/loader.ts';
	import type { System } from '#lib/rules/pipeline.ts';
	import { damageTypeLabel, senseLabel } from '#lib/combat/attacks.ts';
	import { why } from '#lib/combat/provenance-text.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { metres, signed } from '#lib/util/format.ts';
	import { stateLabel } from '#lib/content/states.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import Icon from '#lib/components/Icon.svelte';

	let {
		sheet,
		graph,
		system,
		showArmorClass = true,
	}: {
		sheet: CharacterSheet;
		graph: ContentGraph | null;
		system: System;
		/** Off where the host prints the Armor Class right above the strip. */
		showArmorClass?: boolean;
	} = $props();

	/** What a statement means for this character; `neutral` (a sense) wears no sign. */
	type Tone = 'good' | 'bad' | 'neutral';
	interface Statement {
		id: string;
		/** The case, which leads: a damage type, a condition, "Against spells". */
		subject: string;
		/** What holds in that case: "resistant", "advantage", "+2", "60 ft". */
		effect: string;
		tone: Tone;
		/** Where it comes from, or how its number was reached — the popover's text. */
		why: string;
	}
	interface Group {
		id: string;
		label: string;
		statements: Statement[];
	}

	const AC_TARGET = 'ac';
	const ATTACKED = 'attacked';

	/** The word for a qualifier after "against" — a NOUN ("against spells"). Open vocabulary like a
	 *  damage type: a pack may write its own, and one nobody has translated reads as written. */
	const qualifierLabel = (scope: string) => $_(`qualifier.${scope}`, { default: scope });
	/** …and the same qualifier where it MODIFIES a noun — "spell attacks". English needs a different
	 *  word in the two positions; Ukrainian parenthesises it, so its entries are the nominative gloss. */
	const qualifierAttributive = (scope: string) =>
		$_(`qualifierAttributive.${scope}`, { default: scope });
	const effectWord = (effect: string) => $_(`combat.defense.effect.${effect}`);

	const damage = (types: string[], effect: string, tone: Tone): Statement[] =>
		types.map((type) => ({
			id: `${effect}:${type}`,
			subject: damageTypeLabel(type, $_),
			effect: effectWord(effect),
			tone,
			why: '',
		}));

	const groups = $derived.by((): Group[] => {
		const { resist, immune, vulnerable } = sheet.damageSensitivities;
		const conditions: Statement[] = graph
			? sheet.conditionImmunities.map((id) => ({
					id: `condition:${id}`,
					subject: stateLabel(graph, system, id, app.activeLocale),
					effect: effectWord('immune'),
					tone: 'good',
					why: '',
				}))
			: [];

		// one group per target, in the order the facts arrived
		const qualified = new Map<string, Statement[]>();
		for (const [i, q] of sheet.qualifiedDefenses.entries()) {
			const statement: Statement = {
				id: `${q.target}:${i}`,
				subject: $_('combat.defense.against', { values: { kind: qualifierLabel(q.scope) } }),
				effect: q.swing === undefined ? signed(q.amount ?? 0) : effectWord(q.swing),
				tone: q.swing === 'disadvantage' || (q.amount ?? 0) < 0 ? 'bad' : 'good',
				why: q.source,
			};
			qualified.set(q.target, [...(qualified.get(q.target) ?? []), statement]);
		}

		const attacked: Statement[] = sheet.incomingAttacks.map((a, i) => ({
			id: `${ATTACKED}:${i}`,
			subject: a.scope
				? $_('combat.defense.attacksOf', { values: { kind: qualifierAttributive(a.scope) } })
				: $_('combat.defense.anyAttack'),
			effect: effectWord(a.swing),
			// the attacker's advantage is this character's bad news
			tone: a.swing === 'advantage' ? 'bad' : 'good',
			why: a.source,
		}));

		const senses: Statement[] = Object.entries(sheet.senses)
			.filter(([, comp]) => comp.value > 0)
			.map(([name, comp]) => ({
				id: name,
				subject: senseLabel(name, $_),
				effect: $_('units.distance', { values: { feet: comp.value, metres: metres(comp.value) } }),
				tone: 'neutral',
				why: why(comp, $_),
			}));

		const groupLabel = (id: string) =>
			$_(`combat.defense.group.${id}`, {
				default: $_(`combat.sensitivity.${id}`, { default: id }),
			});
		return [
			{
				id: AC_TARGET,
				label: groupLabel('armorClass'),
				statements: qualified.get(AC_TARGET) ?? [],
			},
			{ id: ATTACKED, label: groupLabel(ATTACKED), statements: attacked },
			{
				id: 'damage',
				label: groupLabel('damage'),
				statements: [
					...damage(resist, 'resistant', 'good'),
					...damage(immune, 'immune', 'good'),
					...damage(vulnerable, 'vulnerable', 'bad'),
				],
			},
			{ id: 'conditions', label: groupLabel('conditions'), statements: conditions },
			...[...qualified]
				.filter(([target]) => target !== AC_TARGET)
				.map(([id, statements]) => ({ id, label: groupLabel(id), statements })),
			{ id: 'senses', label: groupLabel('senses'), statements: senses },
		].filter((group) => group.statements.length);
	});
	const beingHit = $derived(groups.filter((g) => g.id === AC_TARGET || g.id === ATTACKED));
	const rest = $derived(groups.filter((g) => g.id !== AC_TARGET && g.id !== ATTACKED));
</script>

{#snippet rows(list: Group[])}
	<div class="def-rows">
		{#each list as group (group.id)}
			<div class="def-row">
				<span class="def-label">{group.label}</span>
				<span class="def-items">
					{#each group.statements as statement (statement.id)}
						<span class="def-item def-item--{statement.tone}" use:provenance={statement.why}>
							{#if statement.tone !== 'neutral'}<span
									class="def-sign"
									role="img"
									aria-label={$_(`combat.defense.${statement.tone}`)}
								>
									<Icon
										name={statement.tone === 'good' ? 'circle-plus' : 'circle-minus'}
										size={14}
									/>
								</span>{/if}<span class="def-subject">{statement.subject}</span>
							<span class="def-effect">{statement.effect}</span>
						</span>
					{/each}
				</span>
			</div>
		{/each}
	</div>
{/snippet}

{#if groups.length}
	<div class="def-groups">
		{#if beingHit.length}
			<div class="def-zone">
				{#if showArmorClass}
					<span class="def-ac" use:provenance={why(sheet.ac, $_)}>
						<b>{sheet.ac.value}</b>
						{$_('combat.sensitivity.ac')}
					</span>
				{/if}
				{@render rows(beingHit)}
			</div>
		{/if}
		{#if rest.length}{@render rows(rest)}{/if}
	</div>
{/if}

<style>
	.def-groups {
		display: grid;
		gap: var(--space-2);
		flex: 1 1 0;
		min-width: 0;
	}
	/* being hit stands apart from the rest: what an attacker rolls is not a roll on this sheet */
	.def-zone {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: var(--space-4);
		align-items: start;
		padding-bottom: var(--space-2);
		border-bottom: var(--border-thin) solid var(--color-border);
	}
	.def-zone:last-child {
		padding-bottom: 0;
		border-bottom: 0;
	}
	.def-zone > .def-rows:only-child {
		grid-column: 1 / -1;
	}
	.def-ac {
		color: var(--color-text-muted);
		font-size: var(--font-size-xs);
	}
	.def-ac b {
		font-family: var(--font-display);
		font-size: var(--font-size-lg);
		color: var(--color-text);
	}
	.def-rows {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: var(--space-1-5) var(--space-3);
		align-items: baseline;
	}
	.def-row {
		display: contents;
	}
	.def-label {
		font-size: var(--font-size-xs);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--color-text-muted);
	}
	.def-items {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		min-width: 0;
	}
	.def-item {
		display: inline-flex;
		align-items: baseline;
		gap: var(--space-1-5);
		font-size: var(--font-size-sm);
		border-radius: var(--radius-sm);
	}
	/* a statement opens with its case, whatever word the locale put first ("spell attacks") */
	.def-subject {
		display: inline-block;
		font-weight: 600;
	}
	.def-subject::first-letter {
		text-transform: uppercase;
	}
	.def-effect {
		color: var(--color-text-muted);
	}
	.def-sign {
		display: inline-flex;
		align-self: center;
	}
	.def-item--good .def-sign {
		color: var(--color-good);
	}
	.def-item--bad .def-sign {
		color: var(--color-danger);
	}
	/* In a narrow box the label goes above its statements, and the AC above its zone, so the case
	   keeps the width — measured against whichever box the strip was mounted in. */
	@container (max-width: 560px) {
		.def-zone,
		.def-rows {
			grid-template-columns: minmax(0, 1fr);
		}
		.def-zone {
			gap: var(--space-1);
		}
		.def-rows {
			row-gap: var(--space-1);
		}
		.def-label:not(:first-child) {
			margin-top: var(--space-1);
		}
	}
</style>
