/* What a version says about a build: `X.Y.Z` is a release, `X.Y.Z-pre` a build from main nobody
 * released (docs/plan.md ▸ What a release runs).
 *
 * `node tools/app-version.mjs` is release.yml's first step: it refuses what may not be published. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SHAPE = /^(\d+\.\d+\.\d+)(-pre)?$/;

/** The release a version is or leads to, or null for a shape no build may carry.
 *  @param {string} version */
export function readVersion(version) {
	const [, release, pre] = SHAPE.exec(version) ?? [];
	return release ? { release, released: !pre } : null;
}

/** @param {string} path */
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/** The version each file states. A release takes it from one and the app shows it from another. */
export function statedVersions() {
	return {
		'package.json': JSON.parse(read('package.json')).version,
		'src-tauri/tauri.conf.json': JSON.parse(read('src-tauri/tauri.conf.json')).version,
		'src-tauri/Cargo.toml': /^version = "(.+)"$/m.exec(read('src-tauri/Cargo.toml'))?.[1],
		'src-tauri/Cargo.lock': /name = "app"\nversion = "(.+)"/.exec(
			read('src-tauri/Cargo.lock').replaceAll('\r\n', '\n'),
		)?.[1],
	};
}

/** The release the changelog's top section is about. */
export const changelogRelease = () => /^## (\S+)/m.exec(read('docs/changelog.md'))?.[1];

/** The commit a build is made from, marked when the tree holds more than it; '' with no git. */
export function buildCommit() {
	/** @param {string[]} args */
	const git = (...args) =>
		execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' });
	try {
		const commit = git('rev-parse', '--short=8', 'HEAD').trim();
		return git('status', '--porcelain', '--untracked-files=no') ? `${commit}, changed` : commit;
	} catch {
		return ''; // sources unpacked from an archive carry no commit to name
	}
}

/** The version as the app shows it. Only an unreleased one names its commit: a release's tag does.
 *  @param {string} version
 *  @param {string} commit */
export function shownVersion(version, commit) {
	return readVersion(version)?.released === false && commit ? `${version} (${commit})` : version;
}

/** @param {string} reason
 *  @returns {never} */
function refuse(reason) {
	console.error(`not released: ${reason}`);
	process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const stated = statedVersions();
	const version = stated['src-tauri/tauri.conf.json'];
	const parsed = readVersion(version);
	if (new Set(Object.values(stated)).size > 1)
		refuse(`the files disagree on the version: ${JSON.stringify(stated)}`);
	if (!parsed) refuse(`${version} is no version a build may carry`);
	if (!parsed.released) refuse(`${version} is a build from main`);
	if (changelogRelease() !== parsed.release)
		refuse(`the changelog opens with ${changelogRelease()}, not ${parsed.release}`);
}
