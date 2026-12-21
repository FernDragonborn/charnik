/*
 * The Combat view-model: all reactive state ($state), derived values ($derived) and
 * actions for the sheet, in one typed class. A single shared instance (`combat`) is
 * imported by +page.svelte and the area components, so they operate on one state without
 * prop-drilling. Split out of the old monolithic combat/+page.svelte — behaviour unchanged.
 *
 * Methods are arrow-function fields so they can be destructured / passed to markup with the
 * correct `this`. Pure helpers live in #lib/combat/helpers.
 */
import { sayIfFails, toast } from '#lib/toast/toast.ts';
import { t } from '#lib/i18n/index.ts';
import { app } from '#lib/stores/app.svelte.ts';
import { ensureActiveCharacter, saveCharacterGuarded } from '#lib/character/store.svelte.ts';
import { content, loadContentStore } from '#lib/content/store.svelte.ts';
import { deriveSheet, type CharacterSheet, type SkillId } from '#lib/character/derive.ts';
import { localizedName } from '#lib/content/detail.ts';
import { plugins } from '#lib/effects/plugin-store.svelte.ts';
import { DEFAULT_SYSTEM } from '#lib/rules/pipeline.ts';
import { CRIT_THRESHOLD_MAX } from '#lib/rules/core.ts';
import { MAX_CHARACTER_LEVEL } from '#lib/build/rules.ts';
import type { Character, ShortRestMode } from '#lib/character/schema.ts';
import { arrangementOf, editableArrangementOf } from '#lib/character/arrangement.ts';
import { playLayout } from './play-layout.svelte.ts';
import { characterFeatures } from '#lib/character/features.ts';
import { MineView } from './mine-view.svelte.ts';
import { InitiativeOffer } from './initiative-offer.svelte.ts';
import { FeatureView } from './feature-view.svelte';
import {
	ACTION_COST,
	ACTION_DEFAULT,
	ATTACK_ACTION_ID,
	actionsHiddenBy,
	isActionHidden,
	type ActionPreset,
} from '#lib/combat/actions.ts';
import {
	GROUP_MODES,
	type GroupMode,
	standardActions,
	buildSpellGroups,
	preparedTalliesOf,
	skillRollTarget,
	type Attack,
	type ExtraAttackRow,
	type StandardAction,
} from '#lib/combat/helpers.ts';
import { RollJournal } from './roll-journal.svelte';
import type { RollSwing } from '#lib/combat/row-menu.ts';
import { snapshotCharacterOnLaunch } from '#lib/character/repository.ts';
import { appendLog, reviseLog, readLog, logLineFor } from '#lib/character/log-repository.ts';
import { getUserStorage } from '#lib/storage/provider.ts';
import { rehydrateLogEntry, rollEffectsFor } from '#lib/combat/roll.ts';
import { afterAttackEffects, consumeAttackEffects } from '#lib/play/effects.ts';
import { ROLL_LIMIT, type RollLimit } from '#lib/effects/token-words.ts';
import type { RollLogEntry } from '#lib/combat/helpers.ts';
import { openDiceTray } from '#lib/dice/tray.svelte.ts';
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
import { spendableLeft } from '#lib/play/resources.ts';
import { Experience } from './experience.svelte';
import { sheetAttacks } from '#lib/combat/form-attacks.ts';
import { PlayOutcomes } from './play-outcomes';

/** The passive-senses row's default skills when the character hasn't customized it (ui.passiveSkills). */
const DEFAULT_PASSIVE_SKILLS: SkillId[] = ['perception', 'investigation', 'insight'];

/**
 * D1 — under the 400-line lint because each unit with a name of its own is a subsystem beside it.
 * What is left is the character (load, sheet, level-up), the display derivations the panels read,
 * and one accessor per moved name.
 *
 * **The accessors are the point, not clutter.** `hpMax` and `die` are declared on two sibling
 * subsystems' host interfaces, five panels destructure `openMenu`, the markup two-way binds
 * `healAmount`, and the behavioural tests drive every one of them from `combat.*`. Moving an
 * implementation is no reason to move the name people call (ui.md ▸ Splitting a large view) — so each carve leaves a
 * one-line forward here and nothing above this file has to know it happened.
 *
 * A subsystem reads back through a `() => this` host thunk. A `$derived` field CANNOT use it: field
 * initialisers run before the constructor assigns `host`, so anything reading the host is a getter.
 * That is why `hitDice`, `hpBar` and `damageTypeOptions` are getters and not `$derived` — they were
 * `$derived` here, where `this` was already whole.
 *
 * Every carve ends with `shot.mjs`: a bound scalar moves fine, but only if its binding is retargeted
 * with it (`bind:value={combat.effects.newEffectDuration}`), and unit tests do not cover that seam.
 */

class CombatVM {
	/** The roll RECORD: the log, its revisions, and the dice tray a roll is built in. Each completed
	 *  roll is also persisted to the active character's `log.jsonl` (B4). */
	journal = new RollJournal(
		(e) => this.persistRoll(e),
		(e) => this.persistRevision(e),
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
	/** Which features show, which are pinned, and the presets that set both — see feature-view.svelte.ts. */
	/** What this screen pinned to Mine, and the one pin every row's menu offers — mine-view.svelte.ts. */
	mine = new MineView(() => this.character);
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
	get damageTypeOptions(): string[] {
		return this.hp.damageTypeOptions;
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
	// read the shared reactive content store → a live content refresh (reloadContent) re-derives the
	// sheet with no page reload, while the character's play-state is left untouched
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
	// pins live in ui.spellsPinned by the spell's REF, as `spellsHidden` does — a bare id pinned every
	// same-id spell of every pack; a map for the panel's lookup, `togglePin` keeps the array the source
	pinned = $derived<Record<string, boolean>>(
		Object.fromEntries(
			(this.character ? arrangementOf(this.character.ui, playLayout.screen).spellsPinned : []).map(
				(ref) => [ref, true],
			),
		),
	);
	togglePin = (ref: string) => {
		const ui = this.character?.ui;
		if (!ui) return;
		const arrangement = editableArrangementOf(ui, playLayout.screen);
		const cur = arrangement.spellsPinned;
		arrangement.spellsPinned = cur.includes(ref) ? cur.filter((x) => x !== ref) : [...cur, ref];
	};
	/** Hidden standard actions, as the menu reads them. Backed by `ui.actionsHidden` (and
	 *  `ui.actionsShown` for the rows a character starts without), so the answer survives a restart
	 *  the way a hidden spell always did. */
	hiddenActions = $derived.by(() => {
		const ui = this.character?.ui;
		return Object.fromEntries(this.actions.map((a) => [a.id, ui ? isActionHidden(a, ui) : false]));
	});
	toggleActionHidden = (id: string) => {
		const ui = this.character?.ui;
		const action = this.actions.find((a) => a.id === id);
		if (!ui || !action) return;
		const flip = (cur: string[]) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
		if (action.byDefault === ACTION_DEFAULT.hidden) ui.actionsShown = flip(ui.actionsShown);
		else ui.actionsHidden = flip(ui.actionsHidden);
	};
	/** Show one named set of actions by writing the same eyes `toggleActionHidden` does. */
	applyActionPreset = (preset: ActionPreset) => {
		const ui = this.character?.ui;
		if (ui) ui.actionsHidden = actionsHiddenBy(this.actions, preset);
	};
	spellGroupBy = $state<GroupMode>('level');
	// which skills show in the passive-senses row — PERSISTED per character in ui.passiveSkills
	// (D19/D3), falling back to the default trio; toggling saves.
	get passiveSkills(): SkillId[] {
		return (this.character?.ui.passiveSkills as SkillId[] | undefined) ?? DEFAULT_PASSIVE_SKILLS;
	}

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
		const hist = await readLog(getUserStorage(), c.id);
		// a line written since the record was unified carries the WHOLE roll; an older one carries only
		// the flattened summary, which is all there ever was in it. Either way
		// it goes through `rehydrateRoll`, which fills the per-die record from the rendered `expr` when
		// the line predates it — the one place the legacy string is still read.
		this.journal.seed(
			hist.map((le) =>
				rehydrateLogEntry(
					le.roll ?? { label: le.label, expr: le.detail ?? '', total: le.result ?? NaN, at: le.t },
				),
			),
		);
	};

	/** Persist one completed roll to the active character's `log.jsonl` (B4). Never awaited — a log
	 *  write must not block or fail a roll — but said when it fails. */
	private persistRoll = (e: RollLogEntry): void => {
		const id = this.character?.id;
		if (!id) return;
		sayIfFails(t('combat.notice.logNotSaved'), appendLog(getUserStorage(), id, logLineFor(e)));
	};

	/** An amendment rewrites the line its roll already wrote — same roll, decided differently. */
	private persistRevision = (e: RollLogEntry): void => {
		const id = this.character?.id;
		if (!id) return;
		sayIfFails(t('combat.notice.logNotSaved'), reviseLog(getUserStorage(), id, logLineFor(e)));
	};

	/** EFX-ROLL: feature-granted named rollables (Sneak Attack, Bardic Inspiration die) — the derive
	 *  already resolved each expr to a dice formula against this character's levels. */
	featureRolls = $derived(this.sheet?.facts.rolls ?? []);
	/** Roll a feature rollable through the tray seam (registered above → opens the rich tray). */
	rollFeature = (r: { id: string; label: string; formula: string; limit?: RollLimit }) => {
		if (r.limit === ROLL_LIMIT.turn && this.economy.isRollUsed(r.id)) {
			this.notify({ text: { key: 'combat.notice.notAvailable', values: { name: r.label } } });
			return;
		}
		openDiceTray({ label: r.label, formula: r.formula });
	};

	/** Piece 3: spend-options on granted resources (Ki → Flurry of Blows…), shown in the actions
	 *  block with a cost chip. `left` is the pool remaining so the UI can disable an unaffordable one. */
	resourceOptions = $derived(
		(this.sheet?.resourceOptions ?? []).map((o) => ({
			...o,
			left:
				this.character && this.sheet
					? spendableLeft(this.character, this.sheet, {
							resource: o.resourceId,
							...(o.stack ? { stack: o.stack } : {}),
						})
					: 0,
		})),
	);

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
	/** The catalog KEY for how the spell list is grouped — the panel header words it. */
	groupByLabel = $derived(`combat.spells.groupBy.${this.spellGroupBy}`);
	cycleGroupBy = () =>
		(this.spellGroupBy =
			GROUP_MODES[(GROUP_MODES.indexOf(this.spellGroupBy) + 1) % GROUP_MODES.length] ?? 'level');

	className = $derived.by(() => {
		if (!this.character || !this.graph) return '';
		const graph = this.graph;
		const classes = this.character.build.classes;
		if (classes.length === 0) return `Level ${this.sheet?.level ?? ''}`;
		// multiclass renders every class ("Wizard 2 / Fighter 3"), not just classes[0]
		return classes
			.map((c) => {
				const row = graph.get(c.class);
				return row ? `${localizedName(row, app.activeLocale)} ${c.level}` : `Level ${c.level}`;
			})
			.join(' / ');
	});
	speciesName = $derived.by(() => {
		const row = this.character?.build.species
			? this.graph?.get(this.character.build.species)
			: undefined;
		return row ? localizedName(row, app.activeLocale) : '';
	});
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

	// configurable passive-sense skills (Pin skills)
	passives = $derived.by(() => {
		const sheet = this.sheet;
		if (!sheet) return [];
		// the KEY only — the word for a skill is `skillName.<id>`, and a view-model has no locale to
		// spend on it (docs/internals/ui.md ▸ Strings live in the catalogs)
		return this.passiveSkills.map((k) => ({
			key: k,
			comp: sheet.passives[k], // effect-adjusted (adv/dis ±5, passive.<skill>), not bare 10+mod
		}));
	});
	togglePassive = (k: SkillId) => {
		const c = this.character;
		if (!c) return;
		const cur = this.passiveSkills;
		c.ui.passiveSkills = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k];
		void saveCharacterGuarded(c);
	};

	/** Total character level across all classes. */
	totalLevel = $derived(this.character?.build.classes.reduce((n, c) => n + c.level, 0) ?? 0);
	/** Can still gain a level — what decides whether the sheet offers the control at all. */
	canLevelUp = $derived(
		this.totalLevel < MAX_CHARACTER_LEVEL && (this.character?.build.classes.length ?? 0) > 0,
	);
	/** Click a standard action (Dash, Hide, …). Spends an action; roll-type ones open their roll,
	 *  no-roll ones just consume the slot. The "Attack" row is a pointer to the Attacks panel. */
	actionClick = (a: StandardAction, input: Event | RollSwing) => {
		if (a.id === ATTACK_ACTION_ID) return; // routes to the Attacks panel; not itself an action spend
		if (a.cost === ACTION_COST.free) return toast(t(a.nameKey), { description: t(a.descKey) });
		if (this.character?.play.inCombat && a.verbs)
			return this.executor.takeStandard(t(a.nameKey), a.verbs);
		if (!this.economy.trySpend('action')) return;
		// the roll's NAME is a key: a standard action is a closed rules vocabulary, so its check reads
		// in the language the log is READ in rather than the one it was made in. Its TARGET is the skill
		// it checks — Hide is a Stealth check, and it must roll the way the skills panel's Stealth row
		// does or the same check rolls two ways depending on which panel you tapped.
		if (a.roll) {
			const [key, mod] = a.roll;
			const name = { text: t(key), key };
			const target = a.skill ? skillRollTarget(a.skill, this.sheet) : undefined;
			if (typeof input === 'number') this.rolls.rollSwung(name, mod, input, target);
			else this.rolls.roll(name, mod, input, target);
		} else if (this.character?.play.inCombat)
			this.notify({
				text: {
					key: 'combat.notice.actionUsed',
					values: { name: a.nameWord },
				},
			});
		// out of combat nothing is charged, so the press says what the action does instead
		else this.notify({ text: { key: a.nameKey }, description: { key: a.descKey } });
	};
	/** Spell casting (slots, upcast, the rolls a cast makes) — see spell-casting.svelte.ts. */
	casting = new SpellCasting(this);
	/* The casting API stays ON the view-model: it is the boundary the markup and the behavioural
	   tests are written against (ui.md ▸ Splitting a large view), and moving 434 lines of implementation out is no reason to
	   move the seam people call. */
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

	// standard actions (from d-charnik); roll ones reference live skills — pure builder in helpers
	actions = $derived.by<StandardAction[]>(() =>
		standardActions(this.sheet, this.character?.system ?? DEFAULT_SYSTEM),
	);
	visibleActions = $derived(this.actions.filter((a) => !this.hiddenActions[a.id]));

	spellGroups = $derived.by(() =>
		this.character && this.graph
			? buildSpellGroups({
					character: this.character,
					sheet: this.sheet,
					graph: this.graph,
					groupBy: this.spellGroupBy,
					pinned: this.pinned,
					hidden: this.character.ui.spellsHidden,
					locale: app.activeLocale,
				})
			: [],
	);
	// B9: worn non-proficient armor blocks spellcasting (RAW rule-block). Surfaced on the spells panel.
	armorBlock = $derived(this.sheet?.spellcasting.armorBlock);
	// A18-tail: per-class prepared accounting (each prepared spell attributed to the class that grants
	// it). Drives the header (via PreparedCaps); the toggle gate uses canTogglePreparedFor directly.
	preparedTallies = $derived(preparedTalliesOf(this.character, this.sheet));

	// conditions for THIS character's system (not a hardcoded edition). Carries the row `id` (not just
	// the label) so applying one emits `apply_condition:<id>` — the DAG then expands the condition
	// row's own `effects` tokens and registers the id in facts.conditions (what the economy + guards
	/** Effects & conditions (catalog, durations, exhaustion) — see effects.svelte.ts. */
	effects = new EffectsEditor(() => this);
	/** Experience points, where this character counts them — see experience.svelte.ts. */
	experience = new Experience(() => this);
	/** The form the character is in, and assuming or leaving one — see form-shift.svelte.ts. */
	forms = new FormShift(() => this);
	// in a form that cannot cast, the Spells panel says so — the same kind of block as the armor one
	formBlock = $derived(this.sheet?.spellcasting.formBlock);
}

/** The single shared Combat view-model instance. */
export const combat = new CombatVM();
