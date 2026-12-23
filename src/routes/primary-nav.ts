import { resolve } from '$app/paths';
import { table, TABLE_ROLE } from './table/table-view-model.svelte';

/** Where the app's own views are, in the top bar's order; Table is there while a seat is held. Every
 *  link goes through `resolve`, which carries the base path the web demo is served under. */
export const primaryNav = () => [
	{ href: resolve(''), key: 'nav.roster', icon: 'user-round' as const },
	{ href: resolve('combat'), key: 'nav.combat', icon: 'swords' as const },
	{ href: resolve('compendium'), key: 'nav.compendium', icon: 'book-open' as const },
	...(table.role !== TABLE_ROLE.none
		? [{ href: resolve('table'), key: 'nav.table', icon: 'users' as const }]
		: []),
	{ href: resolve('settings'), key: 'nav.settings', icon: 'settings' as const },
];
