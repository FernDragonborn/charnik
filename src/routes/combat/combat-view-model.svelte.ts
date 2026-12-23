/*
 * The Combat view-model: all reactive state ($state), derived values ($derived) and
 * actions for the sheet, in one typed class. A single shared instance (`combat`) is
 * imported by +page.svelte and the area components, so they operate on one state without
 * prop-drilling. Split out of the old monolithic combat/+page.svelte — behaviour unchanged.
 *
 * Methods are arrow-function fields so they can be destructured / passed to markup with the
 * correct `this`. Pure helpers live in #lib/combat/helpers.
 */
import { GrantedActions } from './granted-actions.svelte';
import { CharacterHeading } from './character-heading.svelte';
import { PassiveSkills } from './passive-skills.svelte';
import { SpellList } from './spell-list.svelte';
import { ActionList } from './action-list.svelte';
import { app } from '#lib/stores/app.svelte.ts';
import { ensureActiveCharacter } from '#lib/character/store.svelte.ts';
import { content, loadContentStore } from '#lib/content/store.svelte.ts';
import { deriveSheet, type CharacterSheet } from '#lib/character/derive.ts';

import { plugins } from '#lib/effects/plugin-store.svelte.ts';

import { CRIT_THRESHOLD_MAX } from '#lib/rules/core.ts';

import type { Character, ShortRestMode } from '#lib/character/schema.ts';
import { characterFeatures } from '#lib/character/features.ts';
import { MineView } from './mine-view.svelte.ts';
import { InitiativeOffer } from './initiative-offer.svelte.ts';
import { FeatureView } from './feature-view.svelte';

import { type Attack, type ExtraAttackRow } from '#lib/combat/helpers.ts';
import { RollJournal } from './roll-journal.svelte';
import type { RollSwing } from '#lib/combat/row-menu.ts';
import { snapshotCharacterOnLaunch } from '#lib/character/repository.ts';
import { keepRoll, keepRevision, pastRolls } from './roll-history';
import { getUserStorage } from '#lib/storage/provider.ts';
import { rollEffectsFor } from '#lib/combat/roll.ts';
import { afterAttackEffects, consumeAttackEffects } from '#lib/play/effects.ts';

import { isRowActive } from '#lib/content/sources.svelte.ts';
import { EffectsEditor } from './effects-editor.svelte';
import { SheetRolls } from './sheet-rolls.svelte';
import { ActionExecutor } from './action-executor.svelte';
import { PanelLayout } from './panel-layout.svelte';
import { SpellCasting } from './spell-casting.svelte';
import { TurnEconomy } from './turn-economy.svelte';
import { ResourceTracker } from './resource-tracker.svelte';
import { MenuOverlay, type OpenOverlay } from './menu-overlay.svelte';
import { RestControls } from './rest-controls.svelte';
import { HitPoints } from './hit-points.svelte';
import { InventoryTracker } from './inventory.svelte';
import { Concentration } from './concentration';
import { FormShift } from './form-shift.svelte';
import { forgetCharacterState } from './forget-character-state';
import { LOG_KIND } from '#lib/character/log-kind.ts';

import { Experience } from './experience.svelte';
import { sheetAttacks } from '#lib/combat/form-attacks.ts';
import { PlayOutcomes } from './play-outcomes';

/**
 * The character on the play screen: loading it, its sheet, levelling up, and one accessor per name the
 * panels call. Each unit with a name of its own is a subsystem composed here (ui.md ▸ Splitting a
 * large view has the index).
 *
 * **The accessors are the point, not clutter.** `hpMax` and `die` are declared on two sibling
 * subsystems' host interfaces, five panels destructure `openMenu`, the markup two-way binds
 * `healAmount`, and the behavioural tests drive every one of them from `combat.*`.
 *
 * A subsystem reads back through a `() => this` host thunk, which is not assigned while its fields
 * initialise: a field that reads the host is a getter or `$derived.by(() => …)`, both of which wait
 * for the first read.
 *
 * A bound scalar moves only with its binding (`bind:value={combat.effects.newEffectDuration}`), and
 * unit tests do not cover that seam: `shot.mjs` does.
 */

export class CombatVM {
	/** The roll RECORD: the log, its revisions, and the dice tray a roll is built in. Each completed
	 *  roll is also persisted to the active character's `log.jsonl` (B4). */
	journal = new RollJournal(
		(e) => keepRoll(this.character?.id, e),
		(e) => keepRevision(this.character?.id, e),
		() => this.sheet?.critThreshold.value ?? CRIT_THRESHOLD_MAX,
	);
	/** Panel-layout subsystem (columns, collapse, drag) — persists the arrangement onto the character. */
	layout = new PanelLayout(
		(cols) => {
			if (this.character) this.character.ui.panelColumns = cols;
		},
		(ids) => {
			if (this.character) this.character.ui.panelsCollapsed = ids;
		},
		() => this.character?.ui,
	);
	/** Action-economy subsystem (pips, movement, turn/round, in-combat spend checks). */
	economy = new TurnEconomy(() => this);
	/** Resource/rest subsystem (spell slots, resource pips, short/long rests). */
	resources = new ResourceTracker(() => this);
	/** HP, damage/healing and death — see hit-points.svelte.ts. */
	hp = new HitPoints(() => this);
	/** What this screen pinned to Mine, and the one pin every row's menu offers — mine-view.svelte.ts. */
	mine = new MineView(() => this.character);
	/** Which features show, which are pinned, and the presets that set both — see feature-view.svelte.ts. */
	featureView = new FeatureView(
		() => this.character,
		() => this.features,
	);
	/** What is carried, and the play-time verbs on it (equip, attune, qty, use) — N1. */
	inventory = new InventoryTracker(() => this, {
		// an action that makes attacks has no trigger to hang the menu under
		open: (kind, e) => (e ? this.openMenu(kind, e) : this.menus.openMenuCentered(kind)),
		close: () => (this.overlay = null),
	});
	/* The HP verbs stay ON the view-model: `hpMax` and `die` are declared on two sibling subsystems'
	   host interfaces, the panels bind `healAmount`/`hpAmount`, and the behavioural tests drive all
	   of them from here (ui.md ▸ Splitting a large view). */
	/** A dead character's sheet cannot act: what reads this stills the presses that would. */
	get dead(): boolean {
		return (this.character?.play.death ?? null) !== null;
	}
	get hpMax(): number {
		return this.hp.hpMax;
	}
	get hpBar() {
		return this.hp.hpBar;
	}
	get hpAmount(): number {
		return this.hp.hpAmount;
	}
	set hpAmount(v: number) {
		this.hp.hpAmount = v;
	}
	get healAmount(): number {
		return this.hp.healAmount;
	}
	set healAmount(v: number) {
		this.hp.healAmount = v;
	}
	get damageType(): string | null {
		return this.hp.damageType;
	}
	set damageType(v: string | null) {
		this.hp.damageType = v;
	}
	get concentrationSaveMod(): number {
		return this.hp.concentrationSaveMod;
	}
	damage = () => this.hp.damage();
	heal = () => this.hp.heal();
	setTempHp = () => this.hp.setTempHp();
	/* `settle` under the names the behavioural tests call after writing play-state by hand. */
	syncDyingState = () => this.outcomes.settle();
	syncPendingConcentration = this.syncDyingState;
	rollConcentrationSave = () => this.hp.rollConcentrationSave();
	dismissConcentrationSave = () => this.hp.dismissConcentrationSave();
	deathSave = () => this.hp.deathSave();
	toggleDeathSave: HitPoints['toggleDeathSave'] = (...a) => this.hp.toggleDeathSave(...a);
	die = (...a: Parameters<HitPoints['die']>) => this.hp.die(...a);
	revive = () => this.hp.revive();
	/** The short-rest popover + Hit-Dice spending — see rest-controls.svelte.ts. */
	rests = new RestControls(() => this);
	/* The rest verbs stay ON the view-model: the Controls bar, the popover markup and the
	   behavioural tests are all written against these names (ui.md ▸ Splitting a large view). */
	get hitDice() {
		return this.rests.hitDice;
	}
	get hdPick(): Record<string, number> {
		return this.rests.hdPick;
	}
	set hdPick(v: Record<string, number>) {
		this.rests.hdPick = v;
	}
	get hdPickCount(): number {
		return this.rests.hdPickCount;
	}
	get shortRestMode(): ShortRestMode {
		return this.rests.shortRestMode;
	}
	hdPickInc = (...a: Parameters<RestControls['hdPickInc']>) => this.rests.hdPickInc(...a);
	spendHitDie = (...a: Parameters<RestControls['spendHitDie']>) => this.rests.spendHitDie(...a);
	startShortRest = (...a: Parameters<RestControls['startShortRest']>) =>
		this.rests.startShortRest(...a);
	commitShortRest = () => this.rests.commitShortRest();
	/** Menus + the dice-tray seam (where a dropdown opens) — see menu-overlay.svelte.ts. */
	menus = new MenuOverlay(() => this);
	/* The menu verbs stay ON the view-model: five panels destructure `openMenu` off it, and both
	   sibling subsystems declare it on their host interface (ui.md ▸ Splitting a large view). */
	get overlay(): OpenOverlay | null {
		return this.menus.overlay;
	}
	set overlay(v: OpenOverlay | null) {
		this.menus.overlay = v;
	}
	openMenu = (...a: Parameters<MenuOverlay['openMenu']>) => this.menus.openMenu(...a);
	openMenuAt = (...a: Parameters<MenuOverlay['openMenuAt']>) => this.menus.openMenuAt(...a);
	openDice = (...a: Parameters<MenuOverlay['openDice']>) => this.menus.openDice(...a);
	registerTray = () => this.menus.registerTray();
	/** Roll semantics (effect pickup, forced outcomes, the attack roll, Savage Attacker) — see
	 *  rolls.svelte.ts. */
	rolls = new SheetRolls(() => this);
	/* The roll verbs stay ON the view-model: every panel and the behavioural tests call them here,
	   and casting reads `effectsFor`/`openRoll` through the same names (ui.md ▸ Splitting a large view). */
	effectsFor = (...a: Parameters<SheetRolls['effectsFor']>) => this.rolls.effectsFor(...a);
	openRoll = (...a: Parameters<SheetRolls['openRoll']>) => this.rolls.openRoll(...a);
	roll = (...a: Parameters<SheetRolls['roll']>) => this.rolls.roll(...a);
	rollSwung = (...a: Parameters<SheetRolls['rollSwung']>) => this.rolls.rollSwung(...a);
	attackRoll = (at: Attack, e: Event | null, swing?: RollSwing) =>
		this.inventory.shoot(at.id, e, () => this.rolls.attackRoll(at, e, swing));
	/** An extra attack fires like any other shot: what it spends in ammunition waits on the roll. */
	extraAttackRoll = (at: Attack, extra: ExtraAttackRow, e: Event | null, swing?: RollSwing) =>
		this.inventory.shoot(at.id, e, () => this.rolls.extraAttackRoll(at, extra, e, swing));
	/** What the dice tray hands its completed rolls to — the log, plus the weapon-attack reroll offer. */
	recordTrayRolls = (...a: Parameters<SheetRolls['recordTrayRolls']>) =>
		this.rolls.recordTrayRolls(...a);
	savageReroll = () => this.rolls.savageReroll();
	get savageLabel() {
		return this.rolls.savageLabel;
	}
	get savagePendingEntry() {
		return this.rolls.savagePendingEntry;
	}
	graph = $derived(content.graph);
	character = $state<Character | null>(null);

	/** Fully reactive: recomputes whenever the character (HP, effects, shield, auto-calc…), the
	 *  content graph, or the enabled-plugin set changes — so every play-state edit AND a plugin
	 *  enable/disable reflect live in the derived stats. */
	sheet = $derived.by<CharacterSheet | null>(() => {
		void plugins.version; // the plugin registry isn't reactive itself — this tick is its signal
		return this.character && this.graph
			? deriveSheet(this.character, this.graph, isRowActive)
			: null;
	});

	/** Carrying a play-state action out — play-outcomes.ts; here because hosts declare `act`. */
	outcomes = new PlayOutcomes(() => this);
	act = (...a: Parameters<PlayOutcomes['act']>) => this.outcomes.act(...a);
	consumeAttack = () => this.act(consumeAttackEffects);
	attackAfterFirst = (scopes: Set<string>) => {
		const { character, graph } = this;
		if (!character || !graph) return;
		const next = afterAttackEffects(character, graph);
		if (next !== character)
			return rollEffectsFor(deriveSheet(next, graph, isRowActive).facts, 'attack', scopes);
	};
	enact = (...a: Parameters<PlayOutcomes['enact']>) => this.outcomes.enact(...a);
	takeBackTo = (...a: Parameters<PlayOutcomes['takeBackTo']>) => this.outcomes.takeBackTo(...a);
	notify = (...a: Parameters<PlayOutcomes['notify']>) => this.outcomes.notify(...a);

	/** The rounds the newest act passed, when that act was a step of time: what a step back takes
	 *  back. Null once anything else has happened since — the log's take-back reaches further. */
	get lastTimeStep(): number | null {
		const newest = this.journal.log[0];
		if (newest?.kind !== LOG_KIND.time || !newest.delta?.length) return null;
		const rounds = newest.labelValues?.rounds;
		return typeof rounds === 'number' ? rounds : null;
	}
	/** Take the newest step of time back, through the log's own take-back. */
	stepTimeBack = (): void => {
		const newest = this.journal.log[0];
		if (newest && this.lastTimeStep !== null) this.takeBackTo(newest);
	};

	// the clock is the PERSISTED play.round — no VM copy to drift; effect expiry reads it
	get round(): number {
		return this.character?.play.round ?? 0;
	}
	/** Pools that come back at dawn / at dusk — each gates its own control in the time bar, so a
	 *  character with no such pool never sees a button that would do nothing. The STEPS are not gated
	 *  the same way: passing time always advances the round counter and always expires whatever is
	 *  ticking, so the control is never a no-op — and a bar that appeared and vanished as buffs came
	 *  and went was a control the player could not ask for when they wanted it. */
	hasDawnPool = $derived(this.resources.hasBoundaryPool('dawn'));
	hasDuskPool = $derived(this.resources.hasBoundaryPool('dusk'));

	/** The standard actions: which show, and what pressing one does — see action-list.svelte.ts. */
	actionList: ActionList = new ActionList(() => this);

	/** How the spells are listed — see spell-list.svelte.ts. */
	spellList: SpellList = new SpellList(() => this);

	/** The passive skills the player keeps in sight — see passive-skills.svelte.ts. */
	passive: PassiveSkills = new PassiveSkills(() => this);

	// true once `load` resolves with NO active character (empty roster / the user deleted the demo) →
	// the page shows the shared <NoCharacter> empty state instead of the sheet. Distinct from the
	// still-loading state (character null but load not finished).
	noCharacter = $state(false);

	load = async () => {
		this.noCharacter = false;
		await loadContentStore(); // populate the shared graph; `this.graph` derives from it
		// the character opened from the Roster, else a sensible default (demo on first run, else the
		// user's first save, else none → the empty state)
		const c = await ensureActiveCharacter();
		if (c !== this.character) {
			forgetCharacterState(this);
			this.layout.arranging = false;
		}
		// set even when null: a kept previous object is what the autosave wrote back after a delete
		this.character = c;
		if (!c) {
			this.noCharacter = true;
			return;
		}
		// once-per-session snapshot of this character for the rolling backup ring (B3)
		void snapshotCharacterOnLaunch(getUserStorage(), c.id);
		// restore this character's saved panel layout (falls back to the default columns)
		this.layout.restore(c.ui.panelColumns);
		this.layout.restoreCollapsed(c.ui.panelsCollapsed);
		// restore the persisted roll history so the log isn't empty after a reload (B4)
		this.journal.seed(await pastRolls(c.id));
	};

	/** The rolls and spend-options features give — see granted-actions.svelte.ts. */
	granted: GrantedActions = new GrantedActions(() => this);

	/** The N2 action executor — spend-options, action verbs, and the two event boundaries. */
	executor = new ActionExecutor(() => this);
	/* These stay ON the view-model — SHEET verbs, not a subsystem's API; panels and tests call them. */
	activateResourceOption = (...args: Parameters<ActionExecutor['activateResourceOption']>) =>
		this.executor.activateResourceOption(...args);
	useResourceOrEnter = (...args: Parameters<ActionExecutor['useResourceOrEnter']>) =>
		this.executor.useResourceOrEnter(...args);
	/** The last-roll line's initiative roll after combat starts — initiative-offer.svelte.ts. */
	initiative = new InitiativeOffer(() => ({ character: this.character, log: this.journal.log }));
	toggleCombat = () => {
		this.executor.toggleCombat();
		this.initiative.noteToggled();
	};
	nextTurn = () => this.executor.nextTurn();

	/** Class, species and level as the head of the sheet says them — see character-heading.svelte.ts. */
	heading: CharacterHeading = new CharacterHeading(() => this);
	/** Which spell is held, and what ends it — see concentration.ts. */
	concentration = new Concentration(() => this);
	/* The concentration verbs stay ON the view-model: casting and HP declare them on their host
	   interfaces, and the Controls bar, the Effects panel and the tests call them here. */
	get conc() {
		return this.concentration.conc;
	}
	get cantConcentrate(): boolean {
		return this.concentration.cantConcentrate;
	}
	endConcentrationByHand = () => this.concentration.endByHand();
	clearConcentration = () => this.concentration.clear();
	endConcentrationIfBroken = this.syncDyingState;

	/** What this character HAS, to read — the Features panel's whole model. Not derived from the
	 *  sheet's effect list: a feature made purely of prose carries no effect tokens and never reaches
	 *  it (`character/features.ts`). */
	features = $derived.by(() => {
		const c = this.character;
		return c && this.graph ? characterFeatures(c, this.graph) : [];
	});
	/** Spell casting (slots, upcast, the rolls a cast makes) — see spell-casting.svelte.ts. */
	casting = new SpellCasting(this);
	/* The casting API stays ON the view-model: it is the boundary the markup and the behavioural
	   tests are written against (ui.md ▸ Splitting a large view), so the names people call stay here. */
	cast = (...args: Parameters<SpellCasting['cast']>) => this.casting.cast(...args);
	castAtSlot = (...args: Parameters<SpellCasting['castAtSlot']>) =>
		this.casting.castAtSlot(...args);
	castPreview = (...args: Parameters<SpellCasting['castPreview']>) =>
		this.casting.castPreview(...args);
	castableSlots = (...args: Parameters<SpellCasting['castableSlots']>) =>
		this.casting.castableSlots(...args);
	slotRefusal = (...args: Parameters<SpellCasting['slotRefusal']>) =>
		this.casting.slotRefusal(...args);
	ownUses = (...args: Parameters<SpellCasting['ownUses']>) => this.casting.ownUses(...args);
	castablePools = (...args: Parameters<SpellCasting['castablePools']>) =>
		this.casting.castablePools(...args);
	hasCastChoice = (...args: Parameters<SpellCasting['hasCastChoice']>) =>
		this.casting.hasCastChoice(...args);
	castFromPool = (...args: Parameters<SpellCasting['castFromPool']>) =>
		this.casting.castFromPool(...args);
	upcastLadder = (...args: Parameters<SpellCasting['upcastLadder']>) =>
		this.casting.upcastLadder(...args);
	openUpcast = (...args: Parameters<SpellCasting['openUpcast']>) =>
		this.casting.openUpcast(...args);
	togglePrepared = (...args: Parameters<SpellCasting['togglePrepared']>) =>
		this.casting.togglePrepared(...args);
	get upcastSpell() {
		return this.casting.upcastSpell;
	}
	set upcastSpell(v) {
		this.casting.upcastSpell = v;
	}

	attacks = $derived.by<Attack[]>(() =>
		this.character && this.sheet && this.graph
			? sheetAttacks(this.character, this.sheet, this.graph, app.activeLocale)
			: [],
	);

	/** Effects & conditions (catalog, durations, exhaustion) — see effects.svelte.ts. */
	effects = new EffectsEditor(() => this);
	/** Experience points, where this character counts them — see experience.svelte.ts. */
	experience = new Experience(() => this);
	/** The form the character is in, and assuming or leaving one — see form-shift.svelte.ts. */
	forms = new FormShift(() => this);
}

/** The single shared Combat view-model instance. */
export const combat = new CombatVM();
