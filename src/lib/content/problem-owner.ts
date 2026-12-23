import { packNameOf } from './disk';
import type { ContentGraph, ContentIssue } from './loader';
import { bundledPacks } from './packs.svelte';

/** Is this pack one the player brought or wrote? A gap in a pack Charnik ships is not theirs to mend. */
export const isPlayersPack = (root: string): boolean =>
	!bundledPacks.packs.includes(packNameOf(root));

/** The same, for a problem that names its file with the pack's folder in front. */
export const isPlayersFile = (file: string): boolean =>
	isPlayersPack(file.slice(0, Math.max(0, file.lastIndexOf('/'))));

/** Content that did not load is missing from the player's app, whoever wrote it. */
export const concernsPlayer = (issue: ContentIssue): boolean =>
	issue.level === 'error' || isPlayersPack(issue.root);

/** What the Settings badge counts. A drifted file is one the player edited, in any pack. */
export const playersProblemCount = (graph: ContentGraph): number =>
	graph.issues.filter(concernsPlayer).length +
	graph.metaIssues.filter((m) => isPlayersFile(m.file)).length +
	graph.driftItems.length;
