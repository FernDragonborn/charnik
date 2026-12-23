<script lang="ts">
	// The themes as pairs: a row is a family, a column a kind, because a player has two picks, one theme
	// of each kind, and the mode says which is on screen. A cell is drawn in its own theme's colours, so
	// it is chosen by eye; what is done TO a theme (edit, copy, export, delete) waits in its menu.
	import Icon from '../Icon.svelte';
	import ThemeModeSwitch from './ThemeModeSwitch.svelte';
	import { detailsMenu } from '#lib/actions/detailsMenu.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { toast } from '#lib/toast/toast.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { themeOnScreen } from '#lib/stores/theme-on-screen.svelte.ts';
	import { BUILT_IN_THEME, THEME_KIND, type ThemeKind } from '#lib/styles/theme-choice.ts';
	import { themePairs } from '#lib/styles/theme-families.ts';
	import { snapshotBaseTokens, type CustomTheme } from '#lib/styles/customThemes.ts';
	import { walkInlineOptions, walkOptions } from '#lib/util/option-walk.ts';

	let {
		onclone,
		onedit,
		onduplicate,
		onexport,
		ondelete,
	}: {
		/** Copy a built-in, which has no file of its own to edit. */
		onclone: (id: string, name: string) => void;
		onedit: (theme: CustomTheme) => void;
		onduplicate: (theme: CustomTheme) => void;
		onexport: (theme: CustomTheme) => void;
		ondelete: (theme: CustomTheme) => void;
	} = $props();

	interface ThemeCard {
		id: string;
		name: string;
		tokens: Record<string, string>;
		/** The theme's own file, or null for a built-in. */
		file: CustomTheme | null;
	}

	const builtInTokens = {
		dark: snapshotBaseTokens(BUILT_IN_THEME.dark),
		light: snapshotBaseTokens(BUILT_IN_THEME.light),
	};

	const cardOf = (kind: ThemeKind, theme: CustomTheme): ThemeCard => ({
		id: theme.id,
		name: theme.name,
		tokens: { ...builtInTokens[kind], ...theme.tokens },
		file: theme,
	});
	const builtIn = (kind: ThemeKind): ThemeCard => ({
		id: BUILT_IN_THEME[kind],
		name: $_(`settings.themes.builtInName.${kind}`),
		tokens: builtInTokens[kind],
		file: null,
	});

	const pairs = $derived(themePairs(app.customThemes));
	const families = $derived(['Charnik', ...pairs.map(({ family }) => family)]);
	// one column per kind, each its own radio group; a family with no theme of a kind leaves null
	const columns = $derived(
		[THEME_KIND.light, THEME_KIND.dark].map((kind) => {
			const cells = [
				builtIn(kind),
				...pairs.map((pair) => {
					const theme = pair[kind];
					return theme ? cardOf(kind, theme) : null;
				}),
			];
			return {
				kind,
				pick: kind === THEME_KIND.light ? app.lightTheme : app.darkTheme,
				cells,
				cards: cells.filter((cell) => cell !== null),
			};
		}),
	);

	const cardDomId = (id: string) => `theme-card-${id}`;

	function choose(card: ThemeCard): void {
		const waits = themeOnScreen.pick(card.id);
		if (waits)
			toast($_(`settings.themes.waitsForSystem.${waits}`, { values: { name: card.name } }));
	}

	/** The arrows walk down one kind and choose as they go, as a radio group does. */
	function walkColumn(event: KeyboardEvent, card: ThemeCard, cards: ThemeCard[]): void {
		const walk = {
			ids: cards.map(({ id }) => id),
			previewId: card.id,
			onpreview: (next: string) => {
				const target = cards.find(({ id }) => id === next);
				if (target) choose(target);
				document.getElementById(cardDomId(next))?.focus();
			},
		};
		if (!walkOptions(event, walk)) walkInlineOptions(event, walk);
	}

	const closeMenu = (event: Event): void => {
		if (event.currentTarget instanceof Element)
			event.currentTarget.closest('details')?.removeAttribute('open');
	};

	interface ThemeAct {
		label: string;
		run: () => void;
		danger?: boolean;
	}
	const actsOn = ({ id, name, file }: ThemeCard): ThemeAct[] =>
		file
			? [
					{ label: $_('settings.themes.edit'), run: () => onedit(file) },
					{ label: $_('settings.themes.duplicate'), run: () => onduplicate(file) },
					{ label: $_('settings.themes.export'), run: () => onexport(file) },
					{ label: $_('settings.themes.delete'), run: () => ondelete(file), danger: true },
				]
			: [{ label: $_('settings.themes.clone'), run: () => onclone(id, name) }];
</script>

<div class="setting-row">
	<span class="setting-label">{$_('settings.themes.onScreen')}</span>
	<div class="setting-options"><ThemeModeSwitch /></div>
</div>

<!-- The rows are drawn by the grid and the columns are the DOM: a radio group is one kind, and its
     arrows walk down it. A radio says its theme's whole name, so the family's is for the eye. -->
<div class="theme-table">
	{#each families as family, row (row)}
		<span class="family" style:--row={row} aria-hidden="true">{family}</span>
	{/each}
	{#each columns as { kind, pick, cells, cards } (kind)}
		<h3 id="theme-group-{kind}" class="column-name {kind}">
			<Icon name={kind === THEME_KIND.light ? 'sun' : 'moon'} size={13} />
			{$_(`settings.themes.group.${kind}`)}
		</h3>
		<div class="theme-column {kind}" role="radiogroup" aria-labelledby="theme-group-{kind}">
			{#each cells as card, row (row)}
				{#if card}
					{@const picked = pick === card.id}
					<div class="theme-card" class:picked style:--row={row}>
						<button
							class="theme-pick"
							role="radio"
							id={cardDomId(card.id)}
							aria-checked={picked}
							aria-label={card.name}
							use:provenance={card.name}
							tabindex={picked ? 0 : -1}
							style:background={card.tokens['color-bg']}
							style:border-color={card.tokens['color-border']}
							style:color={card.tokens['color-text']}
							onclick={() => choose(card)}
							onkeydown={(event) => walkColumn(event, card, cards)}
						>
							<b>17</b>
							<span class="sample-dot" style:background={card.tokens['color-accent']}></span>
							<span class="sample-dot" style:background={card.tokens['color-resource']}></span>
							<span class="sample-dot" style:background={card.tokens['color-good']}></span>
							{#if picked}<span class="tick"><Icon name="check" size={15} /></span>{/if}
						</button>
						<details class="disclosure theme-menu" use:detailsMenu>
							<summary
								tabindex={picked ? 0 : -1}
								aria-label={$_('settings.themes.actions', { values: { name: card.name } })}
								use:provenance={$_('settings.themes.actions', { values: { name: card.name } })}
							>
								<Icon name="ellipsis" />
							</summary>
							<div class="dropdown-menu">
								{#each actsOn(card) as act (act.label)}
									<button
										class="dropdown-option"
										class:danger={act.danger}
										onclick={(event) => {
											closeMenu(event);
											act.run();
										}}
									>
										{act.label}
									</button>
								{/each}
							</div>
						</details>
					</div>
				{:else}
					<span class="no-half" style:--row={row} aria-hidden="true">
						{$_(`settings.themes.noHalf.${kind}`)}
					</span>
				{/if}
			{/each}
		</div>
	{/each}
</div>

<style>
	.theme-table {
		display: grid;
		grid-template-columns: minmax(0, 1fr) repeat(2, minmax(0, 1.2fr));
		align-items: center;
		gap: var(--space-2) var(--space-3);
		margin-top: var(--space-4-25);
	}
	/* a radio group has no box, so its themes and the families' names share one grid's rows */
	.theme-column {
		display: contents;
	}
	.family,
	.theme-card,
	.no-half {
		grid-row: calc(var(--row) + 2);
	}
	.family {
		grid-column: 1;
		font-size: var(--font-size-sm);
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.column-name {
		grid-row: 1;
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
		margin: 0;
		font-family: var(--font-display);
		font-size: var(--font-size-sm);
	}
	.column-name.light,
	.light > * {
		grid-column: 2;
	}
	.column-name.dark,
	.dark > * {
		grid-column: 3;
	}
	.no-half {
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	.theme-card {
		display: flex;
		align-items: center;
		min-width: 0;
		background: var(--color-surface-2);
		border: var(--border-thick) solid var(--color-border);
		border-radius: var(--radius);
	}
	.theme-card.picked {
		border-color: var(--color-accent);
	}
	.theme-card:has(.theme-pick:focus-visible) {
		outline: var(--focus-ring);
		outline-offset: var(--focus-offset);
	}
	.theme-pick {
		flex: 1;
		min-width: 0;
		min-height: var(--size-touch);
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
		padding: var(--space-1) var(--space-2-5);
		border: 0;
		border-inline-end: var(--border-thin) solid;
		border-start-start-radius: var(--radius-sm);
		border-end-start-radius: var(--radius-sm);
		font: inherit;
		cursor: pointer;
	}
	.theme-pick:focus-visible {
		outline: none;
	}
	.sample-dot {
		flex: none;
		width: var(--size-3);
		height: var(--size-3);
		border-radius: 50%;
	}
	.tick {
		display: inline-flex;
		margin-inline-start: auto;
	}
	.theme-menu {
		flex: none;
	}
	.theme-menu summary {
		display: grid;
		place-items: center;
		width: var(--size-7-5);
		height: var(--size-7-5);
		color: var(--color-text-muted);
		border: 0;
		cursor: pointer;
	}
	.theme-menu .dropdown-menu {
		inset-inline: auto 0;
	}
	.dropdown-option.danger {
		color: var(--color-danger);
	}
	/* a family's name goes above its pair where three columns do not fit */
	@media (max-width: 640px) {
		.theme-table {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: var(--space-1) var(--space-2);
		}
		.family {
			grid-row: calc(var(--row) * 2 + 2);
			grid-column: 1 / -1;
			margin-top: var(--space-2);
		}
		.theme-card,
		.no-half {
			grid-row: calc(var(--row) * 2 + 3);
		}
		.column-name.light,
		.light > * {
			grid-column: 1;
		}
		.column-name.dark,
		.dark > * {
			grid-column: 2;
		}
	}
</style>
