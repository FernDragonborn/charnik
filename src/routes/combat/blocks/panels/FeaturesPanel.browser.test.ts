import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { tick } from 'svelte';
import { startI18n } from '#lib/i18n/index.ts';
import { newCharacter, SYSTEMS } from '#lib/character/schema.ts';
import { featureKey } from '#lib/character/features.ts';
import { REVEAL_ROW } from '#lib/combat/reveal-row.ts';
import { ROW_PANEL } from '#lib/combat/row-order.ts';
import { makeTempContentRoot } from '../../../../test-support/fixtures';
import { combat } from '../../combat-view-model.svelte';
import FeaturesPanel from './FeaturesPanel.svelte';

/* The Features list opens folded to its newest rows, and nothing under the fold is out of reach. */

const TOP_LEVEL = 14;
const systems = `"${SYSTEMS.join(',')}"`;

beforeAll(async () => {
	await startI18n('en');
	combat.graph = await makeTempContentRoot({
		'classes_test.csv': [
			'id,systems,source,name_en,hit_die,saves,text_en',
			`tester,${systems},Test,Tester,d8,str,A class`,
		],
		'class_features_test.csv': [
			'id,systems,source,class_id,level,name_en,text_en',
			...Array.from(
				{ length: TOP_LEVEL },
				(_, at) => `gain_${at + 1},${systems},Test,tester,${at + 1},Gain ${at + 1},Text ${at + 1}`,
			),
		],
	});
});

const open = (system: (typeof SYSTEMS)[number], level: number) => {
	const character = newCharacter('features', 'Features', system);
	character.build.classes = [{ rowId: 'tester-row', class: 'class:Test:tester', level }];
	combat.character = character;
	combat.featureView.setUnfolded(false);
};
const names = () =>
	[...document.querySelectorAll<HTMLElement>('.row-wrap')]
		.filter((row) => row.getClientRects().length > 0 && !row.inert)
		.map((row) => row.querySelector('.row-name')?.textContent);

describe.each(SYSTEMS)('the Features list in %s', (system) => {
	beforeEach(() => open(system, TOP_LEVEL));

	it('opens on the highest level, folded, and unfolds to all of it and back', async () => {
		const panel = await render(FeaturesPanel);
		expect(names()).toEqual([14, 13, 12, 11, 10, 9, 8, 7].map((level) => `Gain ${level}`));
		await panel.getByRole('button', { name: 'All 14' }).click();
		expect(names()).toHaveLength(TOP_LEVEL);
		expect(document.activeElement?.textContent).toContain('Gain 6');
		await panel.getByRole('button', { name: 'Fold' }).click();
		expect(names()).toHaveLength(8);
	});

	it('does not fold a list a few rows longer than the fold', async () => {
		open(system, 10);
		await render(FeaturesPanel);
		expect(names()).toHaveLength(10);
		expect(document.querySelector('.fold-press')).toBeNull();
	});

	it('unfolds for the search when the row it opens is hidden', async () => {
		await render(FeaturesPanel);
		const rows = document.querySelectorAll('.row-wrap');
		rows[rows.length - 1]?.dispatchEvent(new CustomEvent(REVEAL_ROW, { bubbles: true }));
		await tick();
		expect(names()).toContain('Gain 1');
	});

	it('puts a feature gained after the player arranged the list first', async () => {
		const arranged = combat.featureView.visible.map(featureKey).filter((id) => !id.includes('_14'));
		combat.layout.setRowOrder(ROW_PANEL.features, arranged);
		await render(FeaturesPanel);
		expect(names()[0]).toBe('Gain 14');
	});
});
