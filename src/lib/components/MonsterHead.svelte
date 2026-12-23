<script lang="ts">
	import type { Snippet } from 'svelte';
	// The "shapka" of a monster stat block: eyebrow, title, the vitals + abilities panels, and the
	// senses/defenses band. Structural stats are read-only; only the title is editable (translate).
	import { abilityShortLabel } from '#lib/util/format.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { say, sayText } from '#lib/util/say.ts';
	import type { DetailModel } from '#lib/content/detail.ts';
	import type { MonsterModel } from '#lib/content/detail-monster.ts';
	import type { WikiEditDraft } from './wikiEdit';
	import DiceIcon from './DiceIcon.svelte';
	import RollButton from './RollButton.svelte';
	import EditableTitle from './EditableTitle.svelte';

	let {
		detail,
		monster,
		editable = false,
		draft,
		titleAside,
	}: {
		detail: DetailModel;
		monster: MonsterModel;
		editable?: boolean;
		draft?: WikiEditDraft | undefined;
		/** Beside the title: the article's edition switch (`internals/content.md` ▸ One article, two editions). */
		titleAside?: Snippet | undefined;
	} = $props();
</script>

<div class="detail-eyebrow">
	<span>{$_('contentType.monster')}</span>
	<span>
		<span class="monster-type">
			{monster.type.map((part) => say(part, $_)).join(' ')}
		</span>{#if monster.edition}
			· {monster.edition}{/if}
	</span>
</div>
{#if editable && draft}
	<EditableTitle bind:value={draft.name} placeholder={detail.title} />
{:else}
	<div class="title-line">
		<h1>{detail.title}</h1>
		{@render titleAside?.()}
	</div>
{/if}
<div class="content-cols">
	<div class="detail-panel">
		<div class="panel-header eyebrow">{$_('compendium.vitals')}</div>
		<div class="value-row challenge-rating">
			<span class="value-key">{$_('contentField.cr')}</span><span class="challenge-rating-value">
				{monster.cr || '—'}
			</span>
		</div>
		{#if monster.ac}<div class="value-row">
				<span class="value-key">{$_('contentField.ac')}</span><span>{monster.ac}</span>
			</div>{/if}
		{#if monster.initiative}<div class="value-row">
				<span class="value-key">{$_('contentField.initiative')}</span><span>
					{monster.initiative}
				</span>
			</div>{/if}
		{#if monster.hp}
			<div class="value-row">
				<span class="value-key">{$_('contentField.hp')}</span>
				<span>
					{monster.hp}
					{#if monster.hpFormula}<span class="dim">{monster.hpFormula}</span>
						<RollButton
							formula={monster.hpFormula}
							label={$_('compendium.hpRolled')}
							variant="icon"
							title={$_('compendium.rollHp')}
						>
							<DiceIcon size={14} />
						</RollButton>{/if}
				</span>
			</div>
		{/if}
		{#if monster.speed}<div class="value-row">
				<span class="value-key">{$_('contentField.speed')}</span><span>{monster.speed}</span>
			</div>{/if}
	</div>
	<div class="detail-panel">
		<div class="panel-header eyebrow">{$_('combat.section.abilities')}</div>
		<div class="ability-row head" class:has-save={monster.hasSaves}>
			<span></span><span>{$_('compendium.score')}</span><span>
				{$_('compendium.mod')}
			</span>{#if monster.hasSaves}<span>{$_('compendium.save')}</span>{/if}
		</div>
		{#each monster.abilities as a (a.ab)}
			<div class="ability-row" class:has-save={monster.hasSaves}>
				<span class="ab-n">{abilityShortLabel(a.ab, $_)}</span>
				<span>{a.score}</span>
				<span class="amod">{a.mod}</span>
				{#if monster.hasSaves}<span class="ability-save">{a.save ?? a.mod}</span>{/if}
			</div>
		{/each}
	</div>
</div>
{#if monster.band.length || monster.defenses.length}
	<div class="band">
		{#each monster.band as [k, v] (k.key)}
			<div class="band-row">
				<span class="band-key">{sayText(k, $_)}</span><span class="band-value">{say(v, $_)}</span>
			</div>
		{/each}
		{#each monster.defenses as [k, v] (k.key)}
			<div class="band-row defenses">
				<span class="band-key">{sayText(k, $_)}</span><span class="band-value">{say(v, $_)}</span>
			</div>
		{/each}
	</div>
{/if}

<style>
	h1 {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-h2);
		margin: var(--space-1-5) 0 var(--space-3);
	}
	.content-cols {
		display: grid;
		grid-template-columns: 1fr 1.2fr;
		gap: var(--space-3);
		margin-bottom: var(--space-3);
	}
	.detail-panel {
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-md);
		padding: var(--space-2-5) var(--space-3-5);
	}
	.panel-header {
		font-size: var(--font-size-micro);
		margin-bottom: var(--space-1-5);
	}
	.value-row {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: var(--space-2-5);
		padding: var(--space-1) 0;
		border-top: var(--border-thin) solid var(--color-border);
		font-family: var(--font-mono);
		font-size: var(--font-size-sm);
	}
	.value-row:first-of-type {
		border-top: 0;
	}
	.value-row .value-key {
		color: var(--color-text-muted);
	}
	.value-row .dim {
		color: var(--color-text-muted);
	}
	.value-row.challenge-rating {
		padding: var(--space-0-5) 0 var(--space-1-5);
	}
	.value-row.challenge-rating .value-key {
		align-self: center;
	}
	.value-row.challenge-rating .challenge-rating-value {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-h3);
		color: var(--color-accent-bright);
	}
	.ability-row {
		display: grid;
		grid-template-columns: 42px 1fr 1fr;
		gap: var(--space-1-5);
		padding: var(--space-1) 0;
		border-top: var(--border-thin) solid var(--color-border);
		align-items: baseline;
		font-family: var(--font-mono);
		font-size: var(--font-size-sm);
	}
	.ability-row.has-save {
		grid-template-columns: 42px 1fr 1fr 1fr;
	}
	.ability-row:first-of-type {
		border-top: 0;
	}
	.ability-row.head {
		color: var(--color-text-muted);
		font-size: var(--font-size-micro);
	}
	.ability-row .ab-n {
		color: var(--color-accent-bright);
		font-family: var(--font-display);
		font-weight: 600;
	}
	.ability-row .ability-save {
		color: var(--color-good);
	}
	.band {
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-md);
		padding: var(--space-0-5) var(--space-3-5);
		margin-bottom: var(--space-1);
	}
	.band-row {
		display: flex;
		gap: var(--space-3);
		padding: var(--space-1-5) 0;
		border-top: var(--border-thin) solid var(--color-border);
		font-size: var(--font-size-sm);
	}
	.band-row:first-child {
		border-top: 0;
	}
	.band-row .band-key {
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-text-muted);
		min-width: 96px;
		flex: none;
		padding-top: var(--space-0-5);
	}
	.band-row .band-value {
		font-family: var(--font-mono);
		font-size: var(--font-size-sm);
	}
	.band-row.defenses .band-value {
		color: var(--color-accent-bright);
	}
	@container article (max-width: 560px) {
		.content-cols {
			grid-template-columns: 1fr;
		}
	}
</style>
