/*
 * The damage-type glyphs — Lucide (ISC) path data, carried here rather than as thirteen icon files;
 * piercing, bludgeoning and acid are drawn here on Lucide's grid, picked at 14px beside the rest.
 * A plain module rather than the component's own script block because the KEY LIST is data two
 * places need: `DamageIcon` draws them, and the roller's suggestion menu offers them as the damage
 * types it knows by name. One list, so a type can never be drawable and unofferable.
 *
 * Line art in `currentColor`, deliberately NOT colour coded: a roll's colour belongs to what the DIE
 * did (nat 20 gold, nat 1 red), and a second colour axis for the type would fight it.
 * Lucide's `<circle>`s are written as two-arc paths, so every glyph is a flat string[].
 */
const GLYPHS: Record<string, string[]> = {
	// the three physical types read as the weapon that deals them
	slashing: ['m11 19-6-6', 'm5 21-2-2', 'm8 16-4 4', 'M9.5 17.5 21 6V3h-3L6.5 14.5'],
	piercing: ['M5 19 17 7', 'M19 5l-5.3 1.8 3.5 3.5z', 'M6 18H2.5', 'M6 18v3.5'],
	bludgeoning: ['M13.2 3.7 20.3 10.8 16.8 14.3 9.7 7.2z', 'M13.25 10.75 4 20'],
	fire: [
		'M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4',
	],
	cold: [
		'm10 20-1.25-2.5L6 18',
		'M10 4 8.75 6.5 6 6',
		'm14 20 1.25-2.5L18 18',
		'm14 4 1.25 2.5L18 6',
		'm17 21-3-6h-4',
		'm17 3-3 6 1.5 3',
		'M2 12h6.5L10 9',
		'm20 10-1.5 2 1.5 2',
		'M22 12h-6.5L14 15',
		'm4 10 1.5 2L4 14',
		'm7 21 3-6-1.5-3',
		'm7 3 3 6h4',
	],
	lightning: [
		'M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z',
	],
	thunder: [
		'M12 20h.01',
		'M2 8.82a15 15 0 0 1 20 0',
		'M5 12.859a10 10 0 0 1 14 0',
		'M8.5 16.429a5 5 0 0 1 7 0',
	],
	acid: [
		'M3 19c0-1.3 1.6-2 3.5-2h11c1.9 0 3.5.7 3.5 2s-1.6 2-3.5 2h-11C4.6 21 3 20.3 3 19z',
		'M8 14c-1-1-1-2 0-3s1-2 0-3',
		'M12 14c-1-1-1-2 0-3s1-2 0-3s-1-2 0-3',
		'M16 14c-1-1-1-2 0-3s1-2 0-3',
	],
	poison: [
		'M10 11.9a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
		'M6.7 3.4c-.9 2.5 0 5.2 2.2 6.7C6.5 9 3.7 9.6 2 11.6',
		'm8.9 10.1 1.4.8',
		'M17.3 3.4c.9 2.5 0 5.2-2.2 6.7 2.4-1.2 5.2-.6 6.9 1.5',
		'm15.1 10.1-1.4.8',
		'M16.7 20.8c-2.6-.4-4.6-2.6-4.7-5.3-.2 2.6-2.1 4.8-4.7 5.2',
		'M12 13.9v1.6',
		'M13.5 5.4c-1-.2-2-.2-3 0',
		'M17 16.4c.7-.7 1.2-1.6 1.5-2.5',
		'M5.5 13.9c.3.9.8 1.8 1.5 2.5',
	],
	necrotic: [
		'm12.5 17-.5-1-.5 1h1z',
		'M15 22a1 1 0 0 0 1-1v-1a2 2 0 0 0 1.56-3.25 8 8 0 1 0-11.12 0A2 2 0 0 0 8 20v1a1 1 0 0 0 1 1z',
		'M14 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0',
		'M8 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0',
	],
	radiant: [
		'M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0',
		'M12 2v2',
		'M12 20v2',
		'm4.93 4.93 1.41 1.41',
		'm17.66 17.66 1.41 1.41',
		'M2 12h2',
		'M20 12h2',
		'm6.34 17.66-1.41 1.41',
		'm19.07 4.93-1.41 1.41',
	],
	psychic: [
		'M12 18V5',
		'M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4',
		'M17.598 6.5A3 3 0 1 0 12 5a3 3 0 1 0-5.598 1.5',
		'M17.997 5.125a4 4 0 0 1 2.526 5.77',
		'M18 18a4 4 0 0 0 2-7.464',
		'M19.967 17.483A4 4 0 1 1 12 18a4 4 0 1 1-7.967-.517',
		'M6 18a4 4 0 0 1-2-7.464',
		'M6.003 5.125a4 4 0 0 0-2.526 5.77',
	],
	force: ['M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0', 'M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0'],
};

/** The damage types the app can draw. Content may name any type it likes — this is the set that
 *  collapses to an icon, and the set the roller menu offers by name. */
export const DAMAGE_TYPES: string[] = Object.keys(GLYPHS);

/** The glyph paths for a type, or an empty array for one the app has never heard of (homebrew is
 *  free to invent types; the pill then keeps the WORD instead of collapsing to an icon). */
export const damageGlyph = (type: string): string[] => GLYPHS[type.trim().toLowerCase()] ?? [];
