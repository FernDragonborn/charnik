/** A draft of a shipped 2024 condition is not an orphan — audit-dec-18 M1, where it read as one and
 *  either answer of the orphan dialog deleted it. */
import { describe, expect, it } from 'vitest';
import { loadPacks } from '../../test-support/real-content';
import { MemoryStorage } from '../storage/memory';
import { findOrphanDrafts, rowTargetFields, writeDraft } from './store';

describe('drafts of shipped conditions', () => {
	it('an editor draft of a 2024 condition still points at its row', async () => {
		const graph = await loadPacks('srd-2024');
		const condition = graph.rows.find((row) => row.effectiveId.startsWith('condition:'));
		expect(condition).toBeDefined();
		if (!condition) return;
		const s = new MemoryStorage();
		await writeDraft(s, { kind: 'editor', ...rowTargetFields(condition) }, { name_en: 'edited' });
		await writeDraft(
			s,
			{ kind: 'editor', type: condition.type, source: condition.source, id: condition.id },
			{ name_en: 'saved before the scope was kept' },
		);
		expect(await findOrphanDrafts(s, (eid) => graph.get(eid) !== undefined)).toEqual([]);
	});
});
