/**
 * A content row's identity: the scope its slug lives in, and the one spelling of its key.
 */
import { ROW_KIND, TYPE_ALIASES, type ContentType } from './schemas';

/**
 * What scopes a row's slug inside its source — the first segment of `type:source:id`.
 *
 * It is the TYPE for every type but one. The merged state type (CONDEFF) carries two KINDS whose
 * slugs were unique per kind and never globally: `rage` is both a condition (the mechanics) and a
 * catalog entry that applies it, exactly the way `shield` is both a spell and an item. So the kind
 * scopes it — which is also what keeps every saved reference resolving verbatim, since a kind is
 * spelled the way the type it replaced was.
 */
export const identityScope = (type: ContentType, kind: string | undefined): string =>
	(MERGED_TYPES.has(type) && kind?.trim()) || type;

/** A row's effective identity, `scope:source:id` — the ONE place the key is spelled, so a key built
 *  for a draft, a link or an update preview is the key the graph indexed the row under. */
export const effectiveIdOf = (scope: string, source: string, id: string): string =>
	`${scope}:${source}:${id}`;

/** Every identity scope a row of `type` can have: the type itself, and for the merged state type each
 *  kind that scopes its slug. What a reference saved without its scope may resolve under. */
export const identityScopesOf = (type: ContentType): string[] =>
	MERGED_TYPES.has(type) ? [...new Set([type, ...Object.values(ROW_KIND)])] : [type];

/** The types another type was merged INTO — the only ones whose rows scope their slug by `kind`.
 *  Read off the alias table so it cannot drift from it, and narrow on purpose: `kind` is an ordinary
 *  column elsewhere (a species option's subrace/lineage), and scoping identity by it there would
 *  rename every such row's reference. */
const MERGED_TYPES = new Set<ContentType>(Object.values(TYPE_ALIASES).map((a) => a.type));
