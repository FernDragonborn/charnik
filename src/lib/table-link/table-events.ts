/*
 * A table event as either seat's transport hands it over — the desktop's Rust channel or the web
 * seat's worker — held to its shape before anything hears it. A payload began as another app's
 * bytes, so one that does not fit is dropped whole.
 */
import type { z } from 'zod';
import { logger } from '#lib/diag/logger.ts';
import { TABLE_EVENT, type PlayerEvent } from './types';
import { tableEventSchema } from './wire-schema';

/** An event as the transport sends it: one of a seat's, addressed to its table. */
export type TableLinkWireEvent = z.infer<typeof tableEventSchema>;

/** A payload as the event it is, or null when it is not one. */
export function heldToShape(payload: unknown): TableLinkWireEvent | null {
	const parsed = tableEventSchema.safeParse(payload);
	if (parsed.success) return parsed.data;
	// the payload is a peer's and is not logged; that one was refused is worth knowing
	logger.warn('table link: an event that is not one was dropped');
	return null;
}

/** An event as a player's seat hears it, or null when it is a GM's. */
export const playerEvent = (event: TableLinkWireEvent): PlayerEvent | null =>
	event.kind === TABLE_EVENT.request ||
	event.kind === TABLE_EVENT.connection ||
	event.kind === TABLE_EVENT.record
		? event
		: null;
