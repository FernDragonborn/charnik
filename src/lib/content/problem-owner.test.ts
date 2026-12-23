import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ContentGraph, ContentIssue } from './loader';
import { bundledPacks } from './packs.svelte';
import { concernsPlayer, isPlayersFile, playersProblemCount } from './problem-owner';

const issue = (level: ContentIssue['level'], root: string): ContentIssue => ({
	level,
	root,
	key: 'x',
});

describe('whose problem a content problem is', () => {
	beforeEach(() => (bundledPacks.packs = ['srd-2014']));
	afterEach(() => (bundledPacks.packs = []));

	it("leaves a shipped pack's warning out and keeps its error", () => {
		expect(concernsPlayer(issue('warn', 'content/srd-2014'))).toBe(false);
		expect(concernsPlayer(issue('error', 'content/srd-2014'))).toBe(true);
		expect(concernsPlayer(issue('warn', 'content/my-homebrew'))).toBe(true);
	});
	it('reads the pack out of a file label', () => {
		expect(isPlayersFile('content/srd-2014/spells_srd.csv')).toBe(false);
		expect(isPlayersFile('content/mine/spells.csv')).toBe(true);
	});
	it('counts what is theirs, edits to a shipped file included', () => {
		const graph = {
			issues: [issue('warn', 'content/srd-2014'), issue('warn', 'content/mine')],
			metaIssues: [{ file: 'content/srd-2014/a.csv' }],
			driftItems: [{ file: 'content/srd-2014/b.csv' }],
		} as unknown as ContentGraph;
		expect(playersProblemCount(graph)).toBe(2);
	});
});
