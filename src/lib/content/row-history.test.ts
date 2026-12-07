import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '#lib/storage/memory.ts';
import {
	forksOf,
	historyOf,
	recordRowChanges,
	ROW_CHANGE_BY,
	rowChangesInFile,
} from './row-history';

describe('row history', () => {
	it('finds the cells that changed in each row two versions of a file both hold', () => {
		const before = 'id,name_en,cost\nrope,Rope,1 gp\ntorch,Torch,1 cp\nlamp,Lamp,5 sp\n';
		const after =
			'#content-hash: x\nid,name_en,cost\nrope,Rope,2 gp\ntorch,Torch,1 cp\nchain,Chain,5 gp\n';
		const changes = rowChangesInFile(before, after);
		expect([...changes.keys()]).toEqual(['rope']);
		expect(changes.get('rope')).toEqual([{ column: 'cost', before: '1 gp', after: '2 gp' }]);
	});

	it('keeps each row its own list, and finds the forks of a row', async () => {
		const storage = new MemoryStorage();
		const at = '2026-12-07T10:00:00.000Z';
		await recordRowChanges(storage, [
			{ key: 'item:SRD:rope', change: { at, by: ROW_CHANGE_BY.pack, pack: 'srd-2024', cells: [] } },
			{
				key: 'item:Homebrew:rope',
				change: { at, by: ROW_CHANGE_BY.fork, from: 'item:SRD:rope', cells: [] },
			},
		]);
		await recordRowChanges(storage, [
			{ key: 'item:SRD:rope', change: { at, by: ROW_CHANGE_BY.pack, pack: 'srd-2024', cells: [] } },
		]);
		expect(await historyOf(storage, 'item:SRD:rope')).toHaveLength(2);
		expect(await forksOf(storage, 'item:SRD:rope')).toEqual(['item:Homebrew:rope']);
		expect(await historyOf(storage, 'item:SRD:torch')).toEqual([]);
	});
});
