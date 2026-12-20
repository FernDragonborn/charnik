<script lang="ts">
	import type { Snippet } from 'svelte';
	// The "shapka" for every non-spell, non-monster article (species, class, feat, item, …): eyebrow,
	// title, an optional ability grid, and the generic key/value meta grid. Only the title is editable
	// (translate); the meta cells are read-only. Play-mode `actions` (Spellbook) render in the
	// dispatcher below the title, not here.
	import { abilityShortLabel } from '#lib/util/format.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { say, sayText } from '#lib/util/say.ts';
	import type { DetailModel } from '#lib/content/detail.ts';
	import { describedRules } from '#lib/content/overrides.svelte.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { compendiumEntryPath } from '#lib/content/detail.ts';
	import { BASE_PATH } from '#lib/config/base-path.ts';
	import type { WikiEditDraft } from './wikiEdit';
	import EditableTitle from './EditableTitle.svelte';

	let {
		detail,
		editable = false,
		draft,
		titleAside,
	}: {
		detail: DetailModel;
		editable?: boolean;
		draft?: WikiEditDraft | undefined;
		/** Beside the title: the article's edition switch (`internals/content.md` ▸ One article, two editions). */
		titleAside?: Snippet | undefined;
	} = $props();
</script>

<div class="deyebrow">{detail.eyebrow.map((part) => say(part, $_)).join(' · ')}</div>
{#if editable && draft}
	<EditableTitle bind:value={draft.name} placeholder={detail.title} />
{:else}
	<div class="title-line">
		<h1>{detail.title}</h1>
		{@render titleAside?.()}
	</div>
{/if}
{#if detail.abilities.length}
	<div class="abilities">
		{#each detail.abilities as a (a.ab)}
			<div class="ability-block">
				<span class="ability-code">{abilityShortLabel(a.ab, $_)}</span>
				<span class="ability-score">{a.score}</span>
				<span class="markdown">{a.mod}</span>
			</div>
		{/each}
	</div>
{/if}
{#if detail.meta.length}
	<div class="detail-meta">
		<!-- by place, not by label: a +N item has one "Rarity at +N" cell per rung, one key between them -->
		{#each detail.meta as [k, v, explainedBy, links], i (i)}
			<!-- a cell whose words are defined by rows of their own says what they do on hover and on
			     focus: `Mastery: Vex` alone is a word, not a rule -->
			<div class="meta-cell" use:provenance={describedRules(explainedBy ?? [], detail.locale)}>
				<div class="meta-key eyebrow">{sayText(k, $_)}</div>
				<div class="meta-value">
					{#if links}
						<!-- a row it names opens its own article: a class, a subclass, a spell -->
						{#each links as link, at (link.row.effectiveId)}{#if at},
							{/if}<a
								href={compendiumEntryPath(BASE_PATH, link.row.type, link.row.source, link.row.id)}
							>
								{link.label}
							</a>{/each}
					{:else}{say(v, $_)}{/if}
				</div>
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
	.abilities {
		display: grid;
		grid-template-columns: repeat(6, 1fr);
		gap: var(--space-1-5);
		margin-bottom: var(--space-4);
	}
	.ability-block {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1px;
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius);
		padding: var(--space-2) var(--space-1);
		text-align: center;
	}
	.ability-block .ability-code {
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		letter-spacing: 0.08em;
		color: var(--color-text-muted);
	}
	.ability-block .ability-score {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--font-size-md);
	}
	.ability-block .markdown {
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		color: var(--color-accent-bright);
	}
	.meta-cell {
		background: var(--color-surface);
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-md);
		padding: var(--space-1-5) var(--space-2-5);
	}
	.meta-cell :global(.meta-key) {
		font-size: var(--font-size-micro);
	}
	.meta-cell :global(.meta-value) {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-body);
		margin-top: var(--space-0-5);
		overflow-wrap: anywhere;
	}
	@container article (max-width: 560px) {
		.abilities {
			grid-template-columns: repeat(3, 1fr);
		}
	}
</style>
