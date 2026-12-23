/*
 * Barrel for the Combat-view pure helpers. It only re-exports the sibling modules below, one per
 * concern.
 *
 * ADD NEW HELPERS TO THE MATCHING CONCERN FILE, never here:
 *   roll.ts         — roll effects, pips, advantage, tray intent, dice list, roll-log type
 *   defense.ts      — resist/immune/vulnerable + effective max-HP
 *   effects-view.ts — the "Effects & conditions" panel view (buffs/debuffs, resources)
 *   effect-tags.ts, effect-duration.ts — an effect token and its time left, in words
 *   provenance-text.ts — why a number is what it is
 *   attacks.ts      — weapon attack rows, damage parsing, per-weapon magic bonus
 *   spells.ts       — spell rows/groups, cantrip scaling, per-class prepared accounting
 *   actions.ts      — the standard combat actions list
 *   constants.ts    — menu kinds, panel titles, ability names, mod targets, unit formatters
 */
export * from './roll';
export * from './defense';
export * from './effects-view';
export * from './effect-tags';
export * from './effect-duration';
export * from './provenance-text';
export * from './shown-trace';
export * from './attacks';
export * from './attack-names';
export * from './spells';
export * from './actions';
export * from './constants';
// owned by the rules, re-exported for the views that read them beside the helpers
export { titleCase, signed } from '#lib/util/format.ts';
