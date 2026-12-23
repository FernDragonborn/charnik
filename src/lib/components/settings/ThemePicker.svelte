<script lang="ts">
	// The themes as two galleries, dark and light, because a player has two picks: one theme of each
	// kind, and the mode says which is on screen. A card is drawn in its own theme's colours, so it is
	// chosen by eye; what is done TO a theme (edit, copy, export, delete) waits in the card's menu.
	import Icon from '../Icon.svelte';
	import ThemeModeSwitch from './ThemeModeSwitch.svelte';
	import { detailsMenu } from '#lib/actions/detailsMenu.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import { toast } from '#lib/toast/toast.ts';
	import { _ } from '#lib/i18n/index.ts';
	import { app } from '#lib/stores/app.svelte.ts';
	import { themeOnScreen } from '#lib/stores/theme-on-screen.svelte.ts';
	import { BUILT_IN_THEME, THEME_KIND, themeKindOf } from '#lib/styles/theme-choice.ts';
	import { snapshotBaseTokens, type CustomTheme } from '#lib/styles/customThemes.ts';
	import { walkInlineOptions } from '#lib/util/option-walk.ts';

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

	const groups = $derived(
		[THEME_KIND.dark, THEME_KIND.light].map((kind) => ({
			kind,
			pick: kind === THEME_KIND.light ? app.lightTheme : app.darkTheme,
			cards: [
				{
					id: BUILT_IN_THEME[kind],
					name: $_(`settings.themes.builtInName.${kind}`),
					tokens: builtInTokens[kind],
					file: null,
				},
				...app.customThemes
					.filter((theme) => themeKindOf(theme.id, app.customThemes) === kind)
					.map((theme) => ({
						id: theme.id,
						name: theme.name,
						tokens: { ...builtInTokens[kind], ...theme.tokens },
						file: theme,
					})),
			] satisfies ThemeCard[],
		})),
	);

	const cardDomId = (id: string) => `theme-card-${id}`;

	function choose(card: ThemeCard): void {
		const waits = themeOnScreen.pick(card.id);
		if (waits)
			toast($_(`settings.themes.waitsForSystem.${waits}`, { values: { name: card.name } }));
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

{#each groups as { kind, pick, cards } (kind)}
	<section class="theme-group">
		<h3 id="theme-group-{kind}">{$_(`settings.themes.group.${kind}`)}</h3>
		<div class="theme-grid" role="radiogroup" aria-labelledby="theme-group-{kind}">
			{#each cards as card (card.id)}
				{@const picked = pick === card.id}
				<div class="theme-card" class:picked>
					<button
						class="theme-pick"
						role="radio"
						id={cardDomId(card.id)}
						aria-checked={picked}
						tabindex={picked ? 0 : -1}
						onclick={() => choose(card)}
						onkeydown={(event) =>
							walkInlineOptions(event, {
								ids: cards.map(({ id }) => id),
								previewId: card.id,
								onpreview: (next) => {
									const target = cards.find(({ id }) => id === next);
									if (target) choose(target);
									document.getElementById(cardDomId(next))?.focus();
								},
							})}
					>
						<span
							class="theme-sample"
							aria-hidden="true"
							style:background={card.tokens['color-bg']}
							style:border-color={card.tokens['color-border']}
						>
							<span
								class="sample-panel"
								style:background={card.tokens['color-surface']}
								style:border-color={card.tokens['color-border-strong']}
								style:color={card.tokens['color-text']}
							>
								17
								<span style:color={card.tokens['color-text-muted']}>+3</span>
							</span>
							<span class="sample-dot" style:background={card.tokens['color-accent']}></span>
							<span class="sample-dot" style:background={card.tokens['color-resource']}></span>
							<span class="sample-dot" style:background={card.tokens['color-good']}></span>
						</span>
						<span class="theme-name">
							{card.name}
							{#if picked}<Icon name="check" size={13} />{/if}
						</span>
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
			{/each}
		</div>
	</section>
{/each}

<style>
	.theme-group {
		margin-top: var(--space-4-25);
	}
	.theme-group h3 {
		margin: 0 0 var(--space-2);
		font-family: var(--font-display);
		font-size: var(--font-size-body);
	}
	.theme-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: var(--space-3);
	}
	.theme-card {
		position: relative;
		display: flex;
		min-width: 0;
		background: var(--color-surface-2);
		border: var(--border-thin) solid var(--color-border);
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
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-2);
		background: none;
		border: 0;
		font: inherit;
		color: var(--color-text);
		text-align: start;
		cursor: pointer;
	}
	.theme-pick:focus-visible {
		outline: none;
	}
	/* the sample spans the card, over the menu's column too, which has only the name's line to itself */
	.theme-sample {
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
		margin-inline-end: calc(-1 * var(--size-7-5));
		padding: var(--space-2);
		border: var(--border-thin) solid;
		border-radius: var(--radius-sm);
	}
	.sample-panel {
		margin-inline-end: auto;
		padding: var(--space-1) var(--space-2);
		border: var(--border-thin) solid;
		border-radius: var(--radius-xs);
		font-weight: 600;
	}
	.sample-dot {
		flex: none;
		width: var(--size-3);
		height: var(--size-3);
		border-radius: 50%;
	}
	.theme-name {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		min-height: var(--size-6-5);
		font-size: var(--font-size-sm);
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.theme-menu {
		align-self: flex-end;
		flex: none;
	}
	.theme-menu summary {
		display: grid;
		place-items: center;
		width: var(--size-7-5);
		height: var(--size-7-5);
		margin-bottom: var(--space-1-5);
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
</style>
