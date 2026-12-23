/*
 * The theme on screen RIGHT NOW, as reactive state: the player's mode and two picks weighed against
 * the system's preference, which may change while the app is open. The root layout mirrors `id` onto
 * `<html data-theme>`; every way to change the choice goes through here so the rules stay in
 * `theme-choice.ts`.
 */
import { app } from '#lib/stores/app.svelte.ts';
import {
	choiceAfterToggle,
	choiceWithout,
	choiceWithGalleryPick,
	choiceWithPick,
	shownKind,
	shownTheme,
	themeKindOf,
	SYSTEM_PREFERS_DARK,
	type ThemeChoice,
	type ThemeKind,
} from '#lib/styles/theme-choice.ts';

const system = typeof window === 'undefined' ? null : window.matchMedia(SYSTEM_PREFERS_DARK);
let systemPrefersDark = $state(system?.matches ?? true);
system?.addEventListener('change', (event) => (systemPrefersDark = event.matches));

const take = (choice: ThemeChoice): void => {
	app.themeMode = choice.themeMode;
	app.lightTheme = choice.lightTheme;
	app.darkTheme = choice.darkTheme;
};

export const themeOnScreen = {
	get id(): string {
		return shownTheme(app, systemPrefersDark);
	},
	get kind(): ThemeKind {
		return shownKind(app.themeMode, systemPrefersDark);
	},
	toggle(): void {
		take(choiceAfterToggle(app, systemPrefersDark));
	},
	activate(id: string): void {
		take(choiceWithPick(app, id, app.customThemes, systemPrefersDark));
	},
	/** Choose `id` in the gallery. Answers the kind the system still has to turn to before it shows, or
	 *  null when it is on screen now. */
	pick(id: string): ThemeKind | null {
		take(choiceWithGalleryPick(app, id, app.customThemes, systemPrefersDark));
		return themeOnScreen.id === id ? null : themeKindOf(id, app.customThemes);
	},
	forget(id: string): void {
		take(choiceWithout(app, id));
	},
};
