/**
 * Everything still unfinished about a draft, as the builder's "still to do" bar lists it: pure and
 * locale-free, each line a catalog key plus its values, and each tied to the control that fixes it.
 */
import type { StatMethod } from './rules';
import type { buildSpellPicker } from './derive';

/** What part of the sheet a todo is about — the caller maps this to the control that fixes it, so
 *  every line in the "still to do" bar is a link straight to the thing it names. */
type TodoKind =
	| 'name'
	| 'species'
	| 'speciesOption'
	| 'background'
	| 'class'
	| 'levelUp'
	| 'subclass'
	| 'abilities'
	| 'skills'
	| 'languages'
	| 'tools'
	| 'spells'
	| 'feat'
	| 'masteries'
	| 'forms'
	| 'options'
	| 'originFeat'
	| 'startingEquipment'
	/** The walk's own last step, never a line of this list (`guide-steps.ts`). */
	| 'finish';

export interface BuildTodo {
	kind: TodoKind;
	/** i18n key under `build.todo` — a catalog key, never a sentence: this module is pure and has no
	 *  locale, and the same todo has to read correctly in every language the user installs. */
	key: string;
	/** ICU values the key interpolates. */
	values?: Record<string, string | number>;
	/** Required todos block creation and warn on leaving; optional ones are a nudge. */
	required: boolean;
	/** Which class row / feat slot the todo belongs to, when the kind has several instances. */
	index?: number;
	slotKey?: string;
	level?: number;
	/** The spell list a spells todo is about — a class's, or a feat's (Magic Initiate) — so its link
	 *  opens that list rather than whichever the pane showed last. */
	profileId?: string;
	prepareSpells?: boolean;
}

/** An empty field is required in BOTH modes — Strict vs Free decides whether a CAP is enforced, not
 *  whether a choice was made. Over-cap ("remove one") is therefore the only Strict-gated line here. */
export interface BuildTodoInput {
	name: string;
	method: StatMethod;
	strict: boolean;
	hasSpecies: boolean;
	/** The species offers subraces/lineages and none is picked yet. */
	needsSpeciesOption: boolean;
	hasBackground: boolean;
	/** The level a level-up places, while no class has taken it yet; `null` otherwise. */
	levelOwed: number | null;
	hasClass: boolean;
	/** Class rows whose subclass is due at their level and still unchosen. */
	openSubclasses: { index: number; className: string; level: number }[];
	pointsLeft: number;
	/** Languages of the player's choice — species, background, edition, features — not chosen yet.
	 *  Required of a new character; a saved one is only reminded, since its table may have settled
	 *  its languages as its own entries, and a level-up must not wait on them. */
	languagesOwed: { count: number; required: boolean };
	classToolsOwed: number;
	/** Standard-array values not yet given to an ability: an unassigned one sits at the floor. */
	arrayUnassigned: number;
	/** Ability boosts the 5.5e background offers and the player has not placed. */
	backgroundBoostsOwed: number;
	/** ASI slots taken as an improvement whose abilities are not all chosen: an ASI with no ability
	 *  is not an improvement, however the slot reads. */
	asiPicksOwed: { level: number; className: string; owed: number }[];
	classSkillCount: number;
	skillChosenCount: number;
	/** Feat/ASI slots the character has reached and not yet filled. A slot carrying `species` is the
	 *  one the SPECIES grants, and one carrying `feature` a CLASS FEATURE opens (a Fighting Style):
	 *  not a level's improvement, so each says whose grant it is instead. */
	openFeatSlots: OpenFeatSlot[];
	/** Skills the species grants by choice and the player has not picked yet. Its own line, because
	 *  it is its own cap: a species grant never counts against the class's. */
	speciesSkillsOwed: number;
	/** Weapon kinds the 2024 class grants a mastery pick for and the player has not chosen. */
	masteriesOwed: number;
	/** Forms a feature has the character choose ahead of time (2024 Wild Shape) and not yet chosen. */
	formsOwed: number;
	/** Options a class feature has the character choose (a Pact Boon) and not yet chosen. */
	optionsOwed: number;
	/** The background's granted origin feat and how many choices it still asks for. A grant nobody is
	 *  told about is a grant thrown away — Skilled hands out three skills or none. */
	originFeat: { name: string; owed: number };
	/** Starting kits offered and not taken, and the items a taken one still asks which of. A nudge,
	 *  never a requirement: many tables buy their equipment with the gold instead. */
	kitsOwed: number;
	kitPicksOwed: number;
	spellPicker: ReturnType<typeof buildSpellPicker>;
}

/** The four spell todos a caster class can owe, as (condition, key) pairs — written once so the
 *  under-cap and over-cap halves can't drift apart.
 *
 *  An under-cap line is only REQUIRED when the picker it links to has something in it. A pack whose
 *  spells claim no class (`srd-2014` ships exactly that) leaves the Strict pool empty at every level,
 *  and a required todo then blocks creation on a choice the player cannot make — the same reason
 *  `openSubclassChoices` asks `hasOptions`. It stays on the list as a nudge, so the content problem is
 *  visible rather than swallowed. */
function spellTodos(d: BuildTodoInput): BuildTodo[] {
	const out: BuildTodo[] = [];
	const named = d.spellPicker.length > 1; // multiclass: say WHICH class owes the pick
	for (const pc of d.spellPicker) {
		const values = { class: pc.profile.className };
		const profileId = pc.profile.classEffectiveId;
		const canPick = (cantrips: boolean) =>
			pc.groups.some((g) => cantrips === (g.level === 0) && g.spells.length > 0);
		const short: [number, string, string, boolean, boolean][] = [
			[pc.profile.cantripCap - pc.cantripsChosen, 'cantrips', 'cantripsOver', canPick(true), false],
		];
		const book = pc.profile.spellbook;
		if (pc.bookCounts && book)
			short.push([pc.bookCounts.cap - pc.bookCounts.learned, 'spellbookLearn', 'spellbookOver', canPick(false), false]);
		short.push([
			pc.profile.preparedCap - pc.leveledChosen,
			book ? 'spellbookPrepare' : 'spells',
			'spellsOver',
			book ? book.entries.length > pc.leveledChosen : canPick(false),
			!!book,
		]);
		for (const [delta, underKey, overKey, pickable, prepareSpells] of short) {
			if (delta > 0)
				out.push({
					kind: 'spells',
					key: named && (underKey === 'spells' || underKey === 'cantrips') ? `${underKey}For` : underKey,
					values: { count: delta, ...values },
					required: pickable,
					profileId,
					...(prepareSpells ? { prepareSpells } : {}),
				});
			// over-cap is a RULE, not an empty field — only Strict cares
			else if (delta < 0 && d.strict)
				out.push({
					kind: 'spells',
					key: overKey,
					values: { count: -delta },
					required: true,
					profileId,
					...(prepareSpells ? { prepareSpells } : {}),
				});
		}
	}
	return out;
}

/** An open feat slot, and whose grant it is when it is not a level's: the SPECIES' one, or one a
 *  CLASS FEATURE opens (a Fighting Style). */
interface OpenFeatSlot {
	key: string;
	level: number;
	className: string;
	species?: string;
	feature?: string;
}

/** What an open feat slot says — whose grant it is, when it is not a level's. */
const featTodo = (slot: OpenFeatSlot) => ({
	key: slot.species
		? 'speciesFeat'
		: slot.feature
			? 'featureFeat'
			: slot.className
				? 'featIn'
				: 'feat',
	values: {
		level: slot.level,
		class: slot.className,
		species: slot.species ?? '',
		feature: slot.feature ?? '',
	},
});

/**
 * Everything still unfinished about a draft, in the order a player would fix it. Pure and
 * locale-free — each line is a catalog key plus its values, translated where it is rendered.
 *
 * A character is not necessarily built at level 1: every slot the chosen levels opened (subclass,
 * each ASI/feat level) is its own line, so levelling straight to 8 cannot silently skip three
 * choices.
 */
/** The six scores' lines: points unspent, array values not given out, boosts not placed. */
function abilityTodos(d: BuildTodoInput): BuildTodo[] {
	const out: BuildTodo[] = [];
	if (d.method === 'point_buy' && d.pointsLeft > 0)
		out.push({
			kind: 'abilities',
			key: 'abilityPoints',
			values: { count: d.pointsLeft },
			required: true,
		});
	if (d.method === 'standard_array' && d.arrayUnassigned > 0)
		out.push({
			kind: 'abilities',
			key: 'arrayValues',
			values: { count: d.arrayUnassigned },
			required: true,
		});
	if (d.backgroundBoostsOwed > 0)
		out.push({
			kind: 'abilities',
			key: 'backgroundBoosts',
			values: { count: d.backgroundBoostsOwed },
			required: true,
		});
	for (const asi of d.asiPicksOwed)
		out.push({
			kind: 'abilities',
			key: 'asiPicks',
			values: { count: asi.owed, level: asi.level, class: asi.className },
			level: asi.level,
			required: true,
		});
	return out;
}

/** The starting equipment's lines — nudges, never in the way of creating the character. */
function kitTodos(d: BuildTodoInput): BuildTodo[] {
	const out: BuildTodo[] = [];
	if (d.kitsOwed > 0)
		out.push({ kind: 'startingEquipment', key: 'startingEquipment', required: false });
	if (d.kitPicksOwed > 0)
		out.push({
			kind: 'startingEquipment',
			key: 'kitPicks',
			values: { count: d.kitPicksOwed },
			required: false,
		});
	return out;
}

export function buildTodos(d: BuildTodoInput): BuildTodo[] {
	const out: BuildTodo[] = [];
	const need = (ok: boolean, kind: TodoKind) => {
		if (!ok) out.push({ kind, key: kind, required: true });
	};

	need(!!d.name.trim(), 'name');
	need(d.hasSpecies, 'species');
	need(!d.needsSpeciesOption, 'speciesOption');
	need(d.hasClass, 'class');
	need(d.hasBackground, 'background');
	if (d.levelOwed !== null)
		out.push({ kind: 'levelUp', key: 'levelUp', values: { level: d.levelOwed }, required: true });

	for (const s of d.openSubclasses)
		out.push({
			kind: 'subclass',
			key: 'subclass',
			values: { class: s.className, level: s.level },
			index: s.index,
			level: s.level,
			required: true,
		});
	out.push(...abilityTodos(d));
	const needSkills = d.classSkillCount - d.skillChosenCount;
	if (needSkills > 0)
		out.push({ kind: 'skills', key: 'skills', values: { count: needSkills }, required: true });
	if (d.languagesOwed.count > 0)
		out.push({
			kind: 'languages',
			key: 'languages',
			values: { count: d.languagesOwed.count },
			required: d.languagesOwed.required,
		});
	if (d.classToolsOwed > 0)
		out.push({
			kind: 'tools',
			key: 'classTools',
			values: { count: d.classToolsOwed },
			required: true,
		});
	if (d.speciesSkillsOwed > 0)
		out.push({
			kind: 'skills',
			key: 'speciesSkills',
			values: { count: d.speciesSkillsOwed },
			required: true,
		});
	if (d.masteriesOwed > 0)
		out.push({
			kind: 'masteries',
			key: 'masteries',
			values: { count: d.masteriesOwed },
			required: true,
		});
	if (d.formsOwed > 0)
		out.push({
			kind: 'forms',
			key: 'forms',
			values: { count: d.formsOwed },
			required: true,
		});
	if (d.optionsOwed > 0)
		out.push({
			kind: 'options',
			key: 'options',
			values: { count: d.optionsOwed },
			required: true,
		});
	for (const slot of d.openFeatSlots)
		out.push({
			kind: 'feat',
			...featTodo(slot),
			slotKey: slot.key,
			level: slot.level,
			required: true,
		});
	if (d.originFeat.owed > 0)
		out.push({
			kind: 'originFeat',
			key: 'originFeat',
			values: { feat: d.originFeat.name, count: d.originFeat.owed },
			required: true,
		});
	out.push(...spellTodos(d), ...kitTodos(d));
	return out;
}
