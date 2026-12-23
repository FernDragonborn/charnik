/*
 * Choosing spells: one picker, a destination profile, and the Strict caps over each source.
 *
 * Strict shows only legally-pickable spells (the class's access map, cantrips always + leveled up to
 * its max spell level); Free lifts every gate, mirroring the skills toggle.
 */
import { isStrictIn } from '#lib/character/rule-enforcement.ts';
import { toast } from '#lib/toast/toast.ts';
import { t } from '#lib/i18n/index.ts';
import { buildSpellPicker } from '#lib/build/derive.ts';
import { classCasts } from '#lib/character/caster-profile.ts';
import { casterForSpell } from '#lib/character/spell-attribution.ts';
import { spellsFitBookGrants } from '#lib/rules/spellcasting.ts';
import { rowName, rowOfType } from './rows';
import type { BuildVM } from './build-view-model.svelte';

/** What the spell picker needs from the build view-model around it. */
export type SpellPicksHost = Pick<
	BuildVM,
	'draft' | 'edit' | 'graph' | 'sheet' | 'spellList' | 'row' | 'feats' | 'assembled'
>;

export class SpellPicks {
	constructor(private host: () => SpellPicksHost) {}
	profileId = $state<string | null>(null);
	preparing = $state(false);

	/** Does this character cast at all? Asked of the PROFILES rather than of the class rows, because a
	 *  Fighter who took Magic Initiate casts and no class row says so (§D). The class test survives as
	 *  the answer before a sheet exists — the profiles are derived from one. */
	isCaster = $derived.by(() => {
		const host = this.host();
		if ((host.sheet?.spellcasting.classes.length ?? 0) > 0) return true;
		return host.draft.classes.some((c) => {
			const row = rowOfType(host.row(c.classId), 'class');
			return !!row && classCasts(row);
		});
	});

	/** Each profile keeps its own pool and counters; the pane renders only one list. */
	picker = $derived.by(() => {
		const host = this.host();
		return host.graph && host.sheet
			? buildSpellPicker({
					allSpells: host.spellList,
					sheet: host.sheet,
					graph: host.graph,
					strict: isStrictIn(host.draft, 'spells'),
					selectedSpells: host.draft.selectedSpells,
				})
			: [];
	});
	active = $derived(
		this.picker.find((pc) => pc.profile.classEffectiveId === this.profileId) ??
			this.picker[0] ??
			null,
	);
	activeFeat = $derived.by(() =>
		this.host().feats.spells.featSpellPicks.find(
			(choice) => `${choice.feat}.${choice.key}` === this.active?.profile.classEffectiveId,
		),
	);
	activeHeld = $derived.by(() => {
		const profile = this.active?.profile;
		const { draft } = this.host();
		const book = profile?.spellbook;
		const books =
			book?.entries.filter((entry) => !this.preparing || entry.prepared || entry.alwaysPrepared) ??
			[];
		const selected = this.activeFeat
			? (this.activeFeat.spells ?? [])
			: draft.selectedSpells.filter((ref) => {
					if (book) return !this.preparing && this.levelOf(ref) === 0;
					return !draft.spellbook[ref];
				});
		return [
			...new Set([
				...selected,
				...books.map((entry) => entry.spell),
				...(profile?.grantedSpells ?? []),
			]),
		];
	});

	/** The spells a class feature keeps always prepared (a Domain's, an Oath's) — had, never picked. */
	granted = $derived.by(
		() =>
			new Set(
				this.host()
					.sheet?.spellcasting.classes.filter(
						(profile) => profile.chosenSpells === undefined || profile.innate,
					)
					.flatMap((profile) => profile.grantedSpells) ?? [],
			),
	);
	/** What the picker shows as held: the picks, and what a feature grants. */
	held = $derived.by(() => [
		...new Set([
			...this.host().assembled.build.spells.map((entry) => entry.spell),
			...this.host().feats.spells.featSpellPicks.flatMap((choice) => choice.spells ?? []),
			...this.granted,
		]),
	]);

	toggleForActive = (ref: string) => {
		const profile = this.active?.profile;
		if (profile?.innate) return;
		if (this.activeFeat) this.toggleForFeat(this.activeFeat.key, ref);
		else if (profile?.spellbook && this.levelOf(ref) > 0) this.toggleBook(ref);
		else if (this.host().draft.spellbook[ref]) this.sayIfHeldElsewhere(ref);
		else this.toggle(ref);
	};

	/** The picks of a feat that teaches spells, held in its slot and under its own caps. */
	private toggleForFeat(slotKey: string, ref: string): void {
		const { draft, edit } = this.host();
		const current = draft.slotFeatSpells[slotKey];
		if (!current) return;
		const selected = current.spells ?? [];
		const isSelected = selected.includes(ref);
		if (isStrictIn(draft, 'spells')) {
			if (isSelected && edit?.loaded.slotFeatSpells[slotKey]?.spells?.includes(ref)) {
				toast(t('build.notice.strictKnownSpell'));
				return;
			}
			if (!isSelected && this.featIsFull(current.spells, ref)) return;
		}
		if (!isSelected) this.sayIfHeldElsewhere(ref);
		const spells = isSelected ? selected.filter((id) => id !== ref) : [...selected, ref];
		draft.slotFeatSpells = { ...draft.slotFeatSpells, [slotKey]: { ...current, spells } };
	}

	private featIsFull(spells: string[] | undefined, ref: string): boolean {
		if (!this.active) return false;
		const counted = spells ? this.active : { ...this.active, cantripsChosen: 0, leveledChosen: 0 };
		return this.atCap(counted, ref);
	}

	private toggleBook(ref: string): void {
		const active = this.active;
		const profile = active?.profile;
		const book = profile?.spellbook;
		if (!active || !profile || !book || profile.grantedSpells.includes(ref)) return;
		const { draft, edit } = this.host();
		const entry = book.entries.find((held) => held.spell === ref);
		if (this.preparing) {
			if (!entry || entry.alwaysPrepared) return;
			if (
				!entry.prepared &&
				isStrictIn(draft, 'spells') &&
				active.leveledChosen >= profile.preparedCap
			) {
				toast(t('combat.notice.preparedFull', { cap: profile.preparedCap }));
				return;
			}
			draft.spellbook[ref] = {
				...entry.spellbook,
				caster: profile.classEffectiveId,
				prepared: !entry.prepared,
			};
			return;
		}
		if (entry) {
			this.remove(ref);
			return;
		}
		if (draft.selectedSpells.includes(ref)) {
			this.sayIfHeldElsewhere(ref);
			return;
		}
		const refs = [
			...book.entries.filter((held) => !held.spellbook?.copied).map((held) => held.spell),
			ref,
		];
		const spells = refs.flatMap((id) => {
			const row = rowOfType(this.host().graph?.get(id), 'spell');
			return row ? [{ level: row.data.level, school: row.data.school ?? '' }] : [];
		});
		if (isStrictIn(draft, 'spells') && !spellsFitBookGrants(spells, book.grants)) {
			toast(t('build.notice.spellbookLevelFull', { level: this.levelOf(ref) }));
			return;
		}
		this.sayIfHeldElsewhere(ref);
		draft.spellbook[ref] = {
			caster: profile.classEffectiveId,
			prepared: edit?.spellFlags.get(ref)?.prepared ?? false,
		};
		draft.selectedSpells = [...draft.selectedSpells, ref];
	}

	remove = (ref: string) => {
		const host = this.host();
		if (this.granted.has(ref)) {
			toast(t('build.notice.grantedSpell'));
			return;
		}
		if (
			host.edit &&
			isStrictIn(host.draft, 'spells') &&
			(host.edit.spells.has(ref) ||
				Object.values(host.edit.loaded.slotFeatSpells).some((choice) =>
					choice.spells?.includes(ref),
				))
		) {
			toast(t('build.notice.strictKnownSpell'));
			return;
		}
		host.draft.selectedSpells = host.draft.selectedSpells.filter((id) => id !== ref);
		delete host.draft.spellbook[ref];
		host.draft.slotFeatSpells = Object.fromEntries(
			Object.entries(host.draft.slotFeatSpells).map(([key, choice]) => [
				key,
				{
					...choice,
					...(choice.spells ? { spells: choice.spells.filter((id) => id !== ref) } : {}),
				},
			]),
		);
	};

	/** The spell level of a ref, as the content declares it. */
	private levelOf = (ref: string): number =>
		Number(rowOfType(this.host().graph?.get(ref), 'spell')?.data.level ?? 0);

	toggle = (ref: string) => {
		const draft = this.host().draft;
		if (this.granted.has(ref)) {
			toast(t('build.notice.grantedSpell'));
			return;
		}
		if (draft.selectedSpells.includes(ref)) {
			if (this.host().edit && isStrictIn(draft, 'spells') && this.host().edit?.spells.has(ref)) {
				toast(t('build.notice.strictKnownSpell'));
				return;
			}
			draft.selectedSpells = draft.selectedSpells.filter((s) => s !== ref);
			return;
		}
		if (isStrictIn(draft, 'spells') && this.blockedByCap(ref)) return;
		this.sayIfHeldElsewhere(ref);
		draft.selectedSpells = [...draft.selectedSpells, ref];
	};

	/** A spell the character already has from another source. No rule in either SRD forbids learning
	 *  it twice, so the pick is taken; it adds nothing, so it is said. */
	private sayIfHeldElsewhere(ref: string): void {
		if (!this.held.includes(ref)) return;
		toast(t('build.notice.spellAlreadyHeld', { spell: rowName(this.host().graph?.get(ref)) }));
	}

	/**
	 * Is this pick refused by the cap of the class it would be charged to?
	 *
	 * The charge follows `casterForSpell` — the one attribution rule the play sheet and the picker's
	 * own tally already share (RV1). Refusing on "any class whose list holds it" instead is a
	 * different rule from the one that counts: a Cleric 5 / Wizard 5 who is full on cleric picks was
	 * refused *Cure Wounds* as a Wizard, even though nothing would ever have charged it to the cleric.
	 */
	private blockedByCap(ref: string): boolean {
		const sheet = this.host().sheet;
		const owner = casterForSpell(
			sheet
				? {
						spellcasting: {
							classes: sheet.spellcasting.classes.filter(
								(profile) => profile.chosenSpells === undefined,
							),
						},
					}
				: null,
			ref,
		);
		const charged = this.picker.find((pc) => pc.profile.classId === owner?.classId);
		// a spell on no class's list is charged to nobody, so there is no cap to be full
		if (!charged?.profile.accessSpellIds.includes(ref)) return false;
		return this.atCap(charged, ref);
	}

	private atCap(charged: (typeof this.picker)[number], ref: string): boolean {
		const [chosen, cap, what] =
			this.levelOf(ref) === 0
				? ([charged.cantripsChosen, charged.profile.cantripCap, 'capCantrips'] as const)
				: ([charged.leveledChosen, charged.profile.preparedCap, 'capPrepared'] as const);
		if (chosen < cap) return false;
		// the class name only when there is more than one caster to tell apart
		const who = this.picker.length > 1 ? `${charged.profile.className} ` : '';
		toast(t('build.notice.strictCapFull', { who, what: t(`build.notice.${what}`), cap }));
		return true;
	}
}
