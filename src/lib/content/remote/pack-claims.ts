/*
 * What an update brings beside its rows: a source another pack already claims, and the plugins it
 * carries.
 */
import type { Storage } from '#lib/storage/types.ts';
import type { ContentGraph } from '../loader';
import type { RemotePack } from './github';
import type { UpdateError } from './types';
import { packNameOf } from '../disk';
import { FILE_CHANGE, localPackSources, isContentCsv, sourcesIn, type PackDiff } from './diff';
import type { StagedFile } from './pack-staging';

/**
 * Does the incoming pack claim a DIFFERENT `#content-source` than the one on disk? If so this is a
 * new pack wearing an old pack's folder name, and applying it would silently re-namespace every row
 * (identity is `source:id`) — every character reference into this pack would resolve to nothing at
 * once. Refuse and say so; installing it as a separate pack is the honest path.
 *
 * A pack with nothing local to compare against (a fresh install) has nothing to break.
 */
export async function sourceClash(
	storage: Storage,
	pack: string,
	staged: StagedFile[],
): Promise<UpdateError | null> {
	const held = await localPackSources(storage, pack);
	const [local] = held;
	if (local === undefined) return null;
	const decoder = new TextDecoder();
	for (const file of staged) {
		if (!isContentCsv(file.path)) continue;
		const incoming = sourcesIn(decoder.decode(file.bytes)).find((source) => !held.includes(source));
		if (incoming !== undefined)
			return {
				kind: 'i18n',
				key: 'settings.packs.sourceChanged',
				values: { pack, from: local, to: incoming },
			};
	}
	return null;
}

/**
 * Is this pack about to publish rows under a `#content-source` that ANOTHER installed pack already
 * publishes under?
 *
 * Why it matters: the tag is not just a label, it is the namespace half of `source:id` AND the only
 * provenance the compendium prints — a pack stamping `SRD 5.2.1` renders as "5.5e (2024)" beside the
 * real thing, lands in the same source toggle, and collides ids with it. Nothing in the format stops
 * a publisher writing whatever they like there, so the app has to notice that two of them wrote the
 * same thing.
 *
 * Read off the loaded graph, which already knows the source and the pack for every row. No graph
 * (a fresh data dir, tests) means nothing is claimed yet and there is nothing to warn about.
 */
export function sourceClaimedElsewhere(
	graph: ContentGraph | null,
	localPack: string,
	staged: StagedFile[],
): { source: string; owner: string } | null {
	if (!graph) return null;
	const owners = new Map<string, string>();
	for (const row of graph.rows) {
		const pack = packNameOf(row.root);
		if (pack !== localPack && !owners.has(row.source)) owners.set(row.source, pack);
	}
	const decoder = new TextDecoder();
	for (const file of staged) {
		if (!isContentCsv(file.path)) continue;
		for (const source of sourcesIn(decoder.decode(file.bytes))) {
			const owner = owners.get(source);
			if (owner !== undefined) return { source, owner };
		}
	}
	return null;
}

/** Does this pack ship executable code? A pack may carry plugins (plugins.md §2), and the installer
 *  owes the user that fact BEFORE it installs — arriving inside a pack grants nothing, but it must
 *  never be a surprise either. Returns the namespaces it would add. */
export function pluginsIn(remote: RemotePack): string[] {
	return namespacesOf(remote.files.map((f) => f.path));
}

/**
 * Plugin namespaces whose CODE this update would rewrite — a much sharper thing to say than "this
 * pack contains plugins", and the one the user has to hear: new bytes void the consent hash
 * (plugins.md §6.3), so an enabled plugin STOPS running the moment this is applied and stays
 * stopped until the user approves it again. Sheet numbers change with it. Silence there would read
 * as the app breaking by itself.
 */
export function pluginsTouchedBy(diff: PackDiff): string[] {
	return namespacesOf(
		diff.changes
			.filter((c) => c.kind === FILE_CHANGE.added || c.kind === FILE_CHANGE.changed)
			.map((c) => c.path),
	);
}

/** `<pack>/plugins/<namespace>/…` — the packaging layout (plugins.md §2), read off repo-relative
 *  paths. */
function namespacesOf(paths: string[]): string[] {
	const namespaces = new Set<string>();
	for (const path of paths) {
		const [, dir, namespace] = path.split('/');
		if (dir === 'plugins' && namespace !== undefined) namespaces.add(namespace);
	}
	return [...namespaces].sort();
}
