/*
 * The standard actions (Dash, Hide, …): the rows this edition has, which of them the player hides, and
 * what pressing one does.
 */
import { toast } from '#lib/toast/toast.ts';
import { t } from '#lib/i18n/index.ts';
import { DEFAULT_SYSTEM } from '#lib/rules/pipeline.ts';
import {
	ACTION_COST,
	ACTION_DEFAULT,
	ATTACK_ACTION_ID,
	actionsHiddenBy,
	isActionHidden,
	type ActionPreset,
} from '#lib/combat/actions.ts';
import { standardActions, skillRollTarget, type StandardAction } from '#lib/combat/helpers.ts';
import type { RollSwing } from '#lib/combat/row-menu.ts';
import type { CombatVM } from './combat-view-model.svelte';

/** What this needs of the view-model around it, picked off the class so the two cannot drift apart. */
export type ActionListHost = Pick<
	CombatVM,
	'character' | 'economy' | 'executor' | 'notify' | 'rolls' | 'sheet'
>;

export class ActionList {
	constructor(private host: () => ActionListHost) {}

	/** Hidden standard actions, as the menu reads them. Backed by `ui.actionsHidden` (and
	 *  `ui.actionsShown` for the rows a character starts without), so the answer survives a restart
	 *  the way a hidden spell always did. */
	hiddenActions = $derived.by(() => {
		const ui = this.host().character?.ui;
		return Object.fromEntries(this.actions.map((a) => [a.id, ui ? isActionHidden(a, ui) : false]));
	});
	toggleActionHidden = (id: string) => {
		const ui = this.host().character?.ui;
		const action = this.actions.find((a) => a.id === id);
		if (!ui || !action) return;
		const flip = (cur: string[]) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
		if (action.byDefault === ACTION_DEFAULT.hidden) ui.actionsShown = flip(ui.actionsShown);
		else ui.actionsHidden = flip(ui.actionsHidden);
	};
	/** Show one named set of actions by writing the same eyes `toggleActionHidden` does. */
	applyActionPreset = (preset: ActionPreset) => {
		const ui = this.host().character?.ui;
		if (ui) ui.actionsHidden = actionsHiddenBy(this.actions, preset);
	};
	/** Click a standard action (Dash, Hide, …). Spends an action; roll-type ones open their roll,
	 *  no-roll ones just consume the slot. The "Attack" row is a pointer to the Attacks panel. */
	actionClick = (a: StandardAction, input: Event | RollSwing) => {
		if (a.id === ATTACK_ACTION_ID) return; // routes to the Attacks panel; not itself an action spend
		if (a.cost === ACTION_COST.free) return toast(t(a.nameKey), { description: t(a.descKey) });
		if (this.host().character?.play.inCombat && a.verbs)
			return this.host().executor.takeStandard(t(a.nameKey), a.verbs);
		if (!this.host().economy.trySpend('action')) return;
		// the roll's NAME is a key: a standard action is a closed rules vocabulary, so its check reads
		// in the language the log is READ in rather than the one it was made in. Its TARGET is the skill
		// it checks — Hide is a Stealth check, and it must roll the way the skills panel's Stealth row
		// does or the same check rolls two ways depending on which panel you tapped.
		if (a.roll) {
			const [key, mod] = a.roll;
			const name = { text: t(key), key };
			const target = a.skill ? skillRollTarget(a.skill, this.host().sheet) : undefined;
			if (typeof input === 'number') this.host().rolls.rollSwung(name, mod, input, target);
			else this.host().rolls.roll(name, mod, input, target);
		} else if (this.host().character?.play.inCombat)
			this.host().notify({
				text: {
					key: 'combat.notice.actionUsed',
					values: { name: a.nameWord },
				},
			});
		// out of combat nothing is charged, so the press says what the action does instead
		else this.host().notify({ text: { key: a.nameKey }, description: { key: a.descKey } });
	};

	// standard actions (from d-charnik); roll ones reference live skills — pure builder in helpers
	actions = $derived.by<StandardAction[]>(() =>
		standardActions(this.host().sheet, this.host().character?.system ?? DEFAULT_SYSTEM),
	);
	visibleActions = $derived(this.actions.filter((a) => !this.hiddenActions[a.id]));
}
