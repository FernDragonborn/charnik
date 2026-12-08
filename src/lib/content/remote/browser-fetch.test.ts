import { describe, it, expect } from 'vitest';
import { isPackAddress, readCapped } from './browser-fetch';
import { MAX_REMOTE_BYTES } from './types';

describe('the web fetcher holds to the desktop client’s addresses', () => {
	it('takes a repository API path and a raw file, as `is_pack_host` does', () => {
		expect(isPackAddress('https://api.github.com/repos/o/r/git/trees/main?recursive=1')).toBe(true);
		expect(isPackAddress('https://raw.githubusercontent.com/o/r/main/srd/spells.csv')).toBe(true);
	});
	it('refuses another scheme, host, API path, port or credentials', () => {
		for (const address of [
			'http://raw.githubusercontent.com/o/r/main/a.csv',
			'https://example.org/o/r/main/a.csv',
			'https://api.github.com/user',
			'https://raw.githubusercontent.com:8443/o/r/main/a.csv',
			'https://token@raw.githubusercontent.com/o/r/main/a.csv',
			'not a url',
		])
			expect(isPackAddress(address), address).toBe(false);
	});
});

describe('a body is read up to the ceiling and no further', () => {
	it('reads a body under the ceiling byte for byte', async () => {
		const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0x61, 0x0d, 0x0a]);
		expect(await readCapped(new Response(bytes))).toEqual(bytes);
	});
	it('refuses a body past the ceiling whether or not it declares its length', async () => {
		const big = new Uint8Array(MAX_REMOTE_BYTES + 1);
		await expect(readCapped(new Response(big))).rejects.toThrow('larger than');
		const declared = new Response('x', {
			headers: { 'content-length': String(MAX_REMOTE_BYTES + 1) },
		});
		await expect(readCapped(declared)).rejects.toThrow('larger than');
	});
});
