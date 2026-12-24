import { expect, it } from 'vitest';
import {
	changelogRelease,
	readVersion,
	shownVersion,
	statedVersions,
} from '../tools/app-version.mjs';

it('every file states the same version, and the changelog opens with the release it leads to', () => {
	const versions = new Set(Object.values(statedVersions()));
	expect([...versions]).toHaveLength(1);
	expect(readVersion([...versions][0])?.release).toBe(changelogRelease());
});

it('tells a release from a build of main, and knows no third kind', () => {
	expect(readVersion('0.10.0')).toEqual({ release: '0.10.0', released: true });
	expect(readVersion('0.10.0-pre')).toEqual({ release: '0.10.0', released: false });
	for (const odd of ['0.10', '0.10.0-pre.1', '0.10.0-beta.1'])
		expect(readVersion(odd), odd).toBeNull();
});

it('names the commit on a build from main only', () => {
	expect(shownVersion('0.10.0-pre', 'abc12345')).toBe('0.10.0-pre (abc12345)');
	expect(shownVersion('0.10.0-pre', '')).toBe('0.10.0-pre');
	expect(shownVersion('0.10.0', 'abc12345')).toBe('0.10.0');
});
