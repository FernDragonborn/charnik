/*
 * The Combat/Spellbook spell block: build a spell row from content (with cantrip scaling), group
 * spells, and the per-class prepared-spell accounting (which caster a spell is cast as, its cap).
 * Pure.
 */
import { ordinal, titleCase } from '#lib/util/format.ts';
import { tokensOf, type ContentGraph } from '#lib/content/loader.ts';
import { localizedName } from '#lib/content/detail.ts';
import type { HealModifier, RowData } from '#lib/content/schemas.ts';
import type { Character } from '#lib/character/schema.ts';
import type { CharacterSheet } from '#lib/character/derive.ts';
import {
	canCastAsRitual,
	casterForSpell,
	spellEntries,
	type SpellcastingClass,
} from '#lib/character/spellcasting.ts';
// re-exported so `#lib/combat/helpers.ts` (barrel) + existing importers keep the same import site
export { casterForSpell };
import { parseDamageParts, type DamagePart } from './attacks';
import {
	cantripDieMultiplier,
	canTogglePrepared,
	preparedLeveledCount,
	pactPool,
	PACT_SLOT_KEY,
	type PrepareAttempt,
	type PreparableSpell,
} from '#lib/rules/spellcasting.ts';

export const GROUP_MODES = ['level', 'prepared', 'school'] as const;
export type GroupMode = (typeof GROUP_MODES)[number];

/** The effect tokens a magic-weapon buff (Magic Weapon) spawns for a `+n` enhancement bonus: `+n` to
 *  attack AND damage rolls made with ONE weapon, scoped by its content id (`attack.<id>`, the weapon
 *  scope `computeAttacks` matches). Two copies of the same weapon share an id, so both take it — an
 *  inventory entry has no identity of its own to scope to. `n<=0` → none. */
export function enhancementTokens(n: number, weaponId: string): string[] {
	if (n <= 0) return [];
	return [`flat_bonus:attack.${weaponId}+${n}`, `flat_bonus:damage.${weaponId}+${n}`];
}

/** A spell row in the spell block. */
export interface SpellRow {
	id: string;
	/** The content ref (effectiveId) — used to set play.concentration when cast. */
	ref: string;
	name: string;
	/** Spell level (0 = cantrip). Drives which spell slot a cast spends (AUDIT A17). */
	level: number;
	/** Ritual-taggable — only these can be cast as a ritual (no slot). Not all spells qualify (SRD). */
	ritual: boolean;
	/** May THIS character cast it as a ritual as things stand — the tag, the class it is cast as, and
	 *  that class's rule about preparation (`canCastAsRitual`). What the row's control and the cast
	 *  itself both ask, so the two cannot disagree. */
	ritualCast: boolean;
	/** The dice a cast rolls, as written (""2d10 fire""); empty for a spell that rolls none. */
	summary: string;
	/** The row's own effect tokens — what a spell that rolls nothing is captioned from
	 *  (`effects-view` ▸ `effectsCaption`). */
	effectTokens: string[];
	resolution: '' | 'hit' | 'save' | 'auto' | 'temp';
	/** Catalog key for the result chip ('' for utility) — the panel words it. */
	resolutionLabelKey: string;
	/** The ability a save chip is against, as its ID: the short NAME is itself a catalog entry, so the
	 *  panel resolves it rather than baking one language's word into the row. */
	resolutionAbility?: string;
	/** Catalog key for the level chip, with the level as an ICU ordinal value (0 = cantrip). */
	levelTagKey: string;
	levelTagValues?: Record<string, number>;
	castTimeIcon: '' | 'react' | 'bonus'; // casting time → icon before the level
	/** The spell's base damage/healing as typed parts (`parseDamageParts` of the `damage` column) — one
	 *  per damage type so a multi-type spell (Ice Knife's piercing + cold) keeps its types through the
	 *  cast (item 2). Each part carries its own dice pool, flat mod (Magic Missile's "+1", Heal's flat
	 *  70 — so upcast/effect flats fold onto it, not over it, N2), and type. Empty = no damage. */
	damageParts: DamagePart[];
	/** The raw structured `upcast` cell (`kind[:type]:formula;…`), evaluated at cast time against the
	 *  ephemeral slot ctx — NOT here (the slot isn't known until cast). Empty when the spell doesn't
	 *  scale structurally (its `higher_level` prose is the fallback). See src/lib/effects/upcast.ts. */
	upcast: string;
	/** What a healing cast adds to its dice, as the row states it ('' adds nothing). */
	healModifier: '' | HealModifier;
	/** Whether casting this spell requires concentration. */
	concentration: boolean;
	prepState: '' | 'on' | 'always';
}

/** A group of spells (Pinned / by level / by prepared / by school). */
export interface SpellGroup {
	key: string;
	/** English fallback — all a homebrew school's own word ever has. */
	label: string;
	/** Catalog key for `label` when the heading is a closed vocabulary (a spell level, a school, one
	 *  of the four fixed buckets). The panel words it, so a group header reads in the UI language. */
	labelKey?: string;
	/** ICU values for `labelKey` — a NUMBER only (a spell level), never a noun. */
	labelValues?: Record<string, number>;
	slots: { full: number; spent: number } | null;
	rows: SpellRow[];
}

/** Casting-time → the icon shown before the level (↩ reaction, ⚡ bonus). */
export const castingIcon = (ct: string): SpellRow['castTimeIcon'] =>
	/bonus/i.test(ct) ? 'bonus' : /reaction/i.test(ct) ? 'react' : '';

/** A caster class's prepared-spell accounting: how many leveled spells are prepared AGAINST it vs its
 *  own cap. */
export interface PreparedClassTally {
	classId: string;
	className: string;
	count: number;
	cap: number;
}

/** The prepared tallies of a character as the sheet has them — what they chose and what a
 *  feature grants (`spellEntries`). */
export const preparedTalliesOf = (
	character: Character | null | undefined,
	sheet: CharacterSheet | null,
	graph: ContentGraph | null,
) => preparedTalliesByClass(character ? spellEntries(character, sheet) : [], sheet, graph);

/** A cantrip is known, never prepared, whatever its entry's flag says: an entry written by hand or by
 *  an older app may carry it as prepared, and it must not take a prepared spell's place. */
const isCantripRef = (graph: ContentGraph | null, ref: string): boolean => {
	const row = graph?.get(ref);
	return row?.type === 'spell' && Number(row.data.level) === 0;
};

/** Per-class prepared tallies (A18-tail): attribute each prepared leveled spell to the caster class
 *  that grants it — via `casterForSpell`, the SAME access-map binding the builder's picker uses — and
 *  count within that class, so a multiclass caster's prepared limit is enforced PER class instead of
 *  all against `classes[0]`. Always-prepared entries and cantrips never count. One tally per caster profile, in profile order. */
export function preparedTalliesByClass(
	spells: readonly { spell: string; prepared: boolean; alwaysPrepared: boolean }[],
	sheet: CharacterSheet | null,
	graph: ContentGraph | null,
): PreparedClassTally[] {
	const classes = sheet?.spellcasting.classes ?? [];
	const counts = new Map<string, number>();
	for (const s of spells) {
		if (!s.prepared || s.alwaysPrepared || isCantripRef(graph, s.spell)) continue;
		const cls = casterForSpell(sheet, s.spell);
		if (cls) counts.set(cls.classId, (counts.get(cls.classId) ?? 0) + 1);
	}
	return classes.map((c) => ({
		classId: c.classId,
		className: c.className,
		count: counts.get(c.classId) ?? 0,
		cap: c.preparedCap,
	}));
}

/** The prepared-toggle attempt for ONE spell, gated against the cap of the class that GRANTS it
 *  (per-class — A18-tail). The single seam the combat sheet AND the spellbook call, so their
 *  attribution + cap + count wiring can't drift apart (D13): resolve the spell's class, read that
 *  class's tally (count vs cap), and defer the actual rule to `canTogglePrepared`. `entry` is the
 *  spell's play-state row (its prepared flags); a missing/always-prepared/cantrip entry is refused
 *  inside `canTogglePrepared`. Falls back to the primary class + total count for a spell no class
 *  claims (mirrors casterForSpell's own fallback). */
export interface PrepareToggleInput {
	spells: readonly { spell: string; prepared: boolean; alwaysPrepared: boolean }[];
	sheet: CharacterSheet | null;
	graph: ContentGraph | null;
	entry: PreparableSpell | undefined;
	spellRef: string;
}

export function canTogglePreparedFor({
	spells,
	sheet,
	graph,
	entry,
	spellRef,
}: PrepareToggleInput): PrepareAttempt {
	const cls = casterForSpell(sheet, spellRef);
	const tally = cls
		? preparedTalliesByClass(spells, sheet, graph).find((t) => t.classId === cls.classId)
		: undefined;
	const cap = tally?.cap ?? sheet?.spellcasting.classes[0]?.preparedCap ?? 0;
	const count =
		tally?.count ??
		preparedLeveledCount(spells.filter((entry) => !isCantripRef(graph, entry.spell)));
	return canTogglePrepared(entry, isCantripRef(graph, spellRef), cap, count);
}

/** A castable spell paired with its rendered row — the working unit of the grouping helpers. */
type SpEntry = { sp: Character['build']['spells'][number]; row: SpellRow };

/** Bucket by spell level (0 = cantrips), ascending; leveled groups carry their castable slot pool. */
const slotsOf = (full: number | undefined, spent: number): SpellGroup['slots'] =>
	full ? { full, spent } : null;

function groupByLevel(
	all: SpEntry[],
	graph: ContentGraph,
	slotsByLevel: Map<number, number>,
	spellSlotsSpent: Record<string, number>,
): SpellGroup[] {
	const byLevel = new Map<number, SpellRow[]>();
	for (const x of all) {
		const spell = graph.get(x.sp.spell);
		const lvl = spell?.type === 'spell' ? spell.data.level : 0;
		byLevel.set(lvl, [...(byLevel.get(lvl) ?? []), x.row]);
	}
	return [...byLevel.keys()]
		.sort((a, b) => a - b)
		.map((lvl) => ({
			key: String(lvl),
			label: lvl === 0 ? 'Cantrips' : ordinal(lvl),
			labelKey: lvl === 0 ? 'spellLevel.cantrips' : 'spellLevel.nth',
			...(lvl === 0 ? {} : { labelValues: { level: lvl } }),
			// a level the character has no slots of — a cantrip, every level of a pure warlock — shows none
			slots: slotsOf(slotsByLevel.get(lvl), spellSlotsSpent[String(lvl)] ?? 0),
			rows: byLevel.get(lvl) ?? [],
		}));
}

/** Split into Prepared / Not prepared. */
function groupByPrepared(all: SpEntry[]): SpellGroup[] {
	const groups: SpellGroup[] = [];
	const prep = all.filter((x) => x.row.prepState).map((x) => x.row);
	const rest = all.filter((x) => !x.row.prepState).map((x) => x.row);
	if (prep.length)
		groups.push({
			key: 'prep',
			label: 'Prepared',
			labelKey: 'combat.spells.prepared',
			slots: null,
			rows: prep,
		});
	if (rest.length)
		groups.push({
			key: 'unprep',
			label: 'Not prepared',
			labelKey: 'combat.spells.notPrepared',
			slots: null,
			rows: rest,
		});
	return groups;
}

/** Bucket by school (missing → "Other"), alphabetical. */
function groupBySchool(all: SpEntry[], graph: ContentGraph): SpellGroup[] {
	const bySchool = new Map<string, SpellRow[]>();
	for (const x of all) {
		const spell = graph.get(x.sp.spell);
		const sch = (spell?.type === 'spell' ? spell.data.school : '') || 'Other';
		bySchool.set(sch, [...(bySchool.get(sch) ?? []), x.row]);
	}
	return [...bySchool.keys()].sort().map((sch) => ({
		key: 'sch:' + sch,
		label: titleCase(sch),
		// the eight SRD schools are a catalog; a homebrew school is a content row's own word and falls
		// back to it, which is what `default:` at the render site is for
		labelKey: sch === 'Other' ? 'combat.spells.otherSchool' : `spellSchool.${sch.toLowerCase()}`,
		slots: null,
		rows: bySchool.get(sch) ?? [],
	}));
}

/** Group the character's spells for the spell block (Pinned first, then by level / prepared / school),
 *  attaching the castable slot pool per level. Pure — the VM just wraps it in a `$derived`. */
export interface SpellGroupsInput {
	character: Character;
	sheet: CharacterSheet | null;
	graph: ContentGraph;
	groupBy: GroupMode;
	pinned: Record<string, boolean>;
	/** The active UI locale — a row's name is read in it, not in English. */
	locale?: string;
	/** effectiveIds hidden from the sheet via the spellbook eye (Issue #3) — filtered out entirely. */
	hidden?: readonly string[];
}

/** What the play list shows while nothing is being prepared: what can be cast as things stand, and what
 *  the player pinned. A character with nothing prepared sees every spell, or the list would be empty
 *  and not say why. */
export const atHand = (
	row: Pick<SpellRow, 'level' | 'prepState' | 'ritualCast' | 'ref'>,
	all: readonly Pick<SpellRow, 'level' | 'prepState'>[],
	pinned: Readonly<Record<string, boolean>>,
): boolean =>
	row.level === 0 ||
	!!row.prepState ||
	row.ritualCast ||
	!!pinned[row.ref] ||
	!all.some((other) => other.level > 0 && other.prepState);

/** A build entry's prepared state: always-prepared wins, since the toggle cannot unset it. */
export function prepState(sp: {
	prepared: boolean;
	alwaysPrepared: boolean;
}): SpellRow['prepState'] {
	if (sp.alwaysPrepared) return 'always';
	return sp.prepared ? 'on' : '';
}

export function buildSpellGroups({
	character,
	sheet,
	graph,
	groupBy,
	pinned,
	hidden = [],
	locale = 'en',
}: SpellGroupsInput): SpellGroup[] {
	const slotsByLevel = new Map<number, number>();
	for (const p of sheet?.spellcasting.pools ?? [])
		if (!p.forcedUpcast && p.spellLevel) slotsByLevel.set(p.spellLevel, p.max);
	const all: SpEntry[] = spellEntries(character, sheet ?? null)
		.map((sp) => ({
			sp,
			row: spellRow(graph, sp.spell, prepState(sp), {
				charLevel: sheet?.level ?? 1,
				locale,
				caster: casterForSpell(sheet, sp.spell),
			}),
		}))
		.filter((x): x is SpEntry => !!x.row)
		.filter((x) => !hidden.includes(x.row.ref));
	const groups: SpellGroup[] = [];
	const pins = all.filter((x) => pinned[x.row.ref]);
	if (pins.length)
		groups.push({
			key: 'pinned',
			label: '★ Pinned',
			labelKey: 'combat.spells.pinned',
			slots: null,
			rows: pins.map((x) => x.row),
		});

	// Pact Magic (warlock): ONE forced-upcast pool shared by every warlock spell regardless of its own
	// level, so it renders as its own pip strip (a rowless header) rather than per-level pips — clicking
	// a pip spends / restores a pact slot. Excluded from the per-level `slotsByLevel` map above.
	const pact = pactPool(sheet?.spellcasting.pools ?? []);
	if (pact)
		groups.push({
			key: PACT_SLOT_KEY,
			label: `Pact Magic · ${ordinal(pact.spellLevel)}`,
			labelKey: 'combat.spells.pactMagic',
			labelValues: { level: pact.spellLevel },
			slots: { full: pact.max, spent: character.play.spellSlotsSpent[PACT_SLOT_KEY] ?? 0 },
			rows: [],
		});

	if (groupBy === 'level')
		groups.push(...groupByLevel(all, graph, slotsByLevel, character.play.spellSlotsSpent));
	else if (groupBy === 'prepared') groups.push(...groupByPrepared(all));
	else groups.push(...groupBySchool(all, graph));
	return groups;
}

/** resolution → the combat spell-row chip ('' for utility). */
const SP_RES_CHIP: Record<string, SpellRow['resolution']> = {
	attack: 'hit',
	save: 'save',
	auto: 'auto',
	temp: 'temp',
};

/** resolution → the catalog key for the row's result chip ('' for utility); a save names the
 *  ability it is against, which `entryMeta.save` takes as a value. */
const SP_RES_LABEL_KEY: Record<string, string> = {
	attack: 'combat.spells.attackRoll',
	save: 'entryMeta.save',
	auto: 'combat.spells.autoHit',
	temp: 'combat.spells.tempHp',
};

/** Casting dice for a spell: the STRUCTURED `damage` column (healing spells now carry their base dice
 *  there too — never scraped from prose). A DAMAGE cantrip scales its dice by `charLevel` (the 5/11/17
 *  steps — A15: Fire Bolt 1d10 → 2d10 at level 5). A COUNT cantrip (Eldritch Blast: scales BEAMS, not
 *  die size — `count:` upcast) must NOT die-multiply — its extra beams are separate rolls (item 9); its
 *  dice stay at the base 1d10 and the beam count surfaces as a chip + a cast reminder (the per-beam
 *  roller is deferred). */
function castingDice(d: RowData<'spell'>, charLevel: number): string {
	const dmg = d.damage ?? '';
	const countScaled = /(^|;)\s*count\b/.test(d.upcast ?? ''); // beams/instances, not bigger dice
	const scale = d.level === 0 && !countScaled ? cantripDieMultiplier(charLevel) : 1;
	return scale > 1
		? dmg.replace(/(\d+)d(\d+)/gi, (_, n: string, s: string) => `${Number(n) * scale}d${s}`)
		: dmg;
}

/** Build a spell row from the content graph (or null if the ref is missing). `charLevel` scales
 *  cantrip damage dice (the 5/11/17 steps, both editions — AUDIT A15): Fire Bolt is 2d10 at
 *  character level 5, shown AND rolled that way. */
export function spellRow(
	graph: ContentGraph,
	ref: string,
	prep: SpellRow['prepState'],
	/** How the row READS: the character level cantrip dice scale with, and the locale its name is said
	 *  in. One object, because two trailing scalars is where a parameter list stops being readable. */
	{
		charLevel = 1,
		locale = 'en',
		caster,
	}: {
		charLevel?: number;
		locale?: string;
		/** The class the spell is cast as — whose ritual casting, if any, the row answers for. */
		caster?: Pick<SpellcastingClass, 'ritualSource' | 'spellbook'> | undefined;
	} = {},
): SpellRow | null {
	const row = graph.get(ref);
	if (row?.type !== 'spell') return null;
	const d = row.data;
	const lvl = d.level;
	const res = d.resolution ?? 'none';
	const dmg = castingDice(d, charLevel);
	return {
		id: d.id,
		ref,
		// the ONE localized-name reader (F9), as the attacks and features panels already use — the same
		// spell was two different words on one screen
		name: localizedName(row, locale),
		level: lvl,
		summary: dmg,
		effectTokens: tokensOf(row),
		resolution: SP_RES_CHIP[res] ?? '',
		resolutionLabelKey: SP_RES_LABEL_KEY[res] ?? '',
		...(res === 'save' && d.save_ability ? { resolutionAbility: String(d.save_ability) } : {}),
		levelTagKey: lvl === 0 ? 'spellLevel.cantrip' : 'spellLevel.nth',
		...(lvl === 0 ? {} : { levelTagValues: { level: lvl } }),
		castTimeIcon: castingIcon(d.casting_time ?? ''),
		// typed parts keep a multi-type spell's types through the cast (Ice Knife piercing + cold, item 2)
		damageParts: dmg ? parseDamageParts(dmg) : [],
		upcast: d.upcast ?? '',
		healModifier: d.heal_modifier ?? '',
		concentration: d.concentration ?? false,
		ritual: d.ritual ?? false,
		ritualCast: canCastAsRitual(caster, {
			ref,
			ritual: d.ritual ?? false,
			isPrepared: prep !== '',
		}),
		prepState: prep,
	};
}
