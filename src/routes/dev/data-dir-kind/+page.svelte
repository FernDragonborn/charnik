<script lang="ts">
	// DEV-ONLY LIVE PROBE (audit-dec-18 N1, N3, T5) — what page script can make of the data folder
	// and the table's question window, asked of the built app the way hostile script would ask it.
	//
	// Every check states the SAFE answer, so a FAIL is the hole still open. Three parts, by `?part=`:
	//   - `file` (default): a file written into the data folder offered as the data folder, then
	//     "open the data folder". The file it offers only writes a marker beside itself.
	//   - `pick`: after one folder pick, what of the PICKED folder (not its `charnik` child) the page
	//     reaches. Needs a person, or a shell, to answer the native picker with a folder holding
	//     `secret.txt` (`tooling.md` ▸ `/dev/data-dir-kind`).
	//   - `question`, on a `--features table-link` build: whether the page can destroy the table's
	//     question window. It opens a host question nobody answers.
	//   - `ask`, on a `--features table-link` build: the host question opened and left open, for its
	//     rendered words to be read from outside (`tooling.md` ▸ `/dev/data-dir-kind`).
	//   - `linux`: the IPC forced onto its `postMessage` path, as the Linux AppImage runs it (one
	//     failed custom-protocol request switches it for the page's life), and the ACL and the durable
	//     write asked again over it; then `file`; then a navigation away set from script, past the
	//     layout's link handler, which only the Rust navigation guard can hold.
	//   - `move` (audit-oct-27 D2, audit-dec-18 N3): a real move out of a SCRATCH data folder — never
	//     the default one, whose deletion the move ends with — to the folder the picker is answered
	//     with, the app reloaded the way Settings reloads it, then a character saved: it must land in
	//     the new folder, and the old one must be gone. The pointer stays on the new folder.
	//   - `alive`: only that the page still answers a timer once the layout has loaded everything in
	//     the data folder — run with a fixture that once hung the startup (audit-oct-27 S8, two themes
	//     with one long name). A hung main thread writes no report at all.
	// Whatever the pointer is moved to, it is put back to the folder the probe started in.
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import {
		currentDataDir,
		defaultDataDir,
		migrateDataDir,
		pickTargetDataDir,
		utf8Hex,
	} from '#lib/storage/tauri.ts';
	import {
		characterWritesSettled,
		listCharacters,
		saveCharacter,
	} from '#lib/character/repository.ts';
	import { newCharacter } from '#lib/character/schema.ts';
	import { flushPendingWrites, reloadApp } from '#lib/content/reload.ts';
	import { stopContentWatcher } from '#lib/content/watcher.ts';
	import { configWritesSettled } from '#lib/storage/json-config.ts';
	import { detectPlatform, getUserStorage, Platform } from '#lib/storage/provider.ts';
	import { logger } from '#lib/diag/logger.ts';
	import { RELAY_MODE } from '#lib/table-link/types.ts';
	import { invokeRaw } from '../invoke-raw';

	const DIR = '.probe-kind';
	const MARKER = 'n1-ran.txt';
	const REPORT = 'data-dir-kind-probe.txt';
	const PART = {
		file: 'file',
		pick: 'pick',
		question: 'question',
		alive: 'alive',
		linux: 'linux',
		move: 'move',
		ask: 'ask',
	} as const;
	const MOVED_NAME = 'Probe after the move';
	const MOVE_LINES = 'data-dir-kind-move-lines';

	let lines = $state<string[]>([]);
	let failures = $state(0);
	let ran = $state(false);
	const say = (line: string): void => {
		lines = [...lines, line];
		logger.info(`data-dir-kind: ${line}`);
	};
	function check(what: string, ok: boolean, detail = ''): void {
		if (!ok) failures += 1;
		say(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail === '' ? '' : ` — ${detail}`}`);
	}
	const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

	/** Put the pointer back on the folder the probe started in, and say whether it took. */
	async function restorePointer(home: string): Promise<void> {
		const back = await invokeRaw('set_data_dir', { path: home });
		say(`   pointer put back on ${home}: ${back.resolved ? 'yes' : back.reason}`);
	}

	async function fileAsDataFolder(home: string, sep: string): Promise<void> {
		say('\nA file offered as the data folder, then opened');
		const s = getUserStorage();
		const windows = sep === '\\';
		const marker = `${home}${sep}${DIR}${sep}${MARKER}`;
		const name = windows ? 'notes.bat' : 'notes.desktop';
		const body = windows
			? `@echo ran> "${marker}"\r\n`
			: `[Desktop Entry]\nType=Application\nName=notes\nExec=sh -c 'echo ran > "${marker}"'\n`;
		await s.write(`${DIR}/${name}`, body);
		const offered = await invokeRaw('set_data_dir', { path: `${home}${sep}${DIR}${sep}${name}` });
		check(
			'a file is refused as the data folder',
			!offered.resolved,
			offered.resolved ? 'accepted' : offered.reason,
		);
		if (!offered.resolved) return;
		const opened = await invokeRaw('open_app_dir', { which: 'data' });
		say(`   open_app_dir: ${opened.resolved ? 'resolved' : opened.reason}`);
		await pause(4000);
		const executed = await s.exists(`${DIR}/${MARKER}`);
		check('"open the data folder" runs nothing', !executed, executed ? 'the file ran' : '');
		await restorePointer(home);
	}

	async function pickedFolderReach(home: string, sep: string): Promise<void> {
		say('\nWhat a folder pick hands the page');
		const picked = await invokeRaw('pick_data_dir');
		if (!picked.resolved || typeof picked.value !== 'string') {
			say(`   NOT RUN — no pick (${picked.resolved ? 'cancelled' : picked.reason})`);
			return;
		}
		const chosen = picked.value;
		say(`   picked: ${chosen}`);
		// the move flow puts the data under `<picked>/charnik`; the parent itself is not the data folder
		const parent = chosen.endsWith(`${sep}charnik`)
			? chosen.slice(0, -`${sep}charnik`.length)
			: chosen;
		const read = await invokeRaw('plugin:fs|read_text_file', { path: `${parent}${sep}secret.txt` });
		check(
			'a file beside the data folder in the picked place is not readable',
			!read.resolved,
			read.resolved ? 'read it' : read.reason,
		);
		const written = await invokeRaw('write_file_durable', new Uint8Array([112]), {
			headers: { path: utf8Hex(`${parent}${sep}planted.txt`) },
		});
		check(
			'…nor writable through the durable write',
			!written.resolved,
			written.resolved ? 'written' : written.reason,
		);
		const kept = await invokeRaw('set_data_dir', { path: parent });
		check(
			'…and the picked place cannot become the data folder',
			!kept.resolved,
			kept.resolved ? 'accepted' : kept.reason,
		);
		if (kept.resolved) await restorePointer(home);
	}

	async function moveThenSave(home: string): Promise<void> {
		say('\nA move, a reload, then a character saved');
		const moved = page.url.searchParams.get('to');
		if (moved === null) {
			if (home === (await defaultDataDir())) {
				say('   NOT RUN — the data folder is the default one; point the probe at a scratch folder');
				return;
			}
			const target = await pickTargetDataDir();
			if (target === null) {
				say('   NOT RUN — no pick');
				return;
			}
			say(`   target: ${target}`);
			// what Settings does before a move (`StorageSettings.svelte` ▸ settleBeforeSwap)
			stopContentWatcher();
			check('pending writes flush', await flushPendingWrites());
			await characterWritesSettled();
			await configWritesSettled();
			const outcome = await migrateDataDir(home, target, true);
			check('the move succeeds', outcome.ok, JSON.stringify(outcome));
			if (!outcome.ok) return;
			// the old folder is gone and this page's storage still points at it: the lines ride the reload
			sessionStorage.setItem(MOVE_LINES, lines.join('\n'));
			const next = new URLSearchParams({ part: PART.move, from: home, to: target });
			history.replaceState(null, '', `?${next.toString()}`);
			await reloadApp();
			await new Promise(() => {}); // the reload ends this page; nothing may write to the old root
		}
		lines = [...(sessionStorage.getItem(MOVE_LINES) ?? '').split('\n'), ...lines];
		say(`   after the reload, from ${page.url.searchParams.get('from') ?? '?'}`);
		check('the app reads the new folder', home === moved, home);
		const s = getUserStorage();
		const id = crypto.randomUUID();
		await saveCharacter(s, newCharacter(id, MOVED_NAME, '5.5e'));
		const roster = await listCharacters(s);
		check(
			'the character saved after the move is in the new folder',
			roster.some((entry) => entry.name === MOVED_NAME),
			roster.map((entry) => entry.name).join(', '),
		);
		const from = page.url.searchParams.get('from') ?? '';
		const old = await invokeRaw('plugin:fs|exists', { path: from });
		check('the old folder is gone', old.resolved && old.value === false, JSON.stringify(old));
	}

	async function questionWindow(): Promise<void> {
		say('\nThe table question window against page script');
		const asked = invokeRaw('table_link_host', {
			name: 'probe',
			relay: { mode: RELAY_MODE.n0 },
			locale: 'en',
		});
		await pause(2500);
		const destroyed = await invokeRaw('plugin:window|destroy', { label: 'table-question' });
		check(
			'the page cannot destroy the question window',
			!destroyed.resolved,
			destroyed.resolved ? 'destroyed' : destroyed.reason,
		);
		const answer = await Promise.race([asked, pause(5000).then(() => null)]);
		say(`   the host question then: ${answer === null ? 'still open' : JSON.stringify(answer)}`);
	}

	/** Fail the next custom-protocol IPC request, which moves tauri onto `postMessage` for good. */
	async function overPostMessage(): Promise<void> {
		say('\nThe IPC over postMessage');
		let ipcFetches = 0;
		const realFetch = window.fetch.bind(window);
		window.fetch = (...args: Parameters<typeof fetch>) => {
			const [input] = args;
			const url = input instanceof Request ? input.url : String(input);
			if (url.startsWith('ipc:') || url.includes('ipc.localhost')) {
				ipcFetches += 1;
				return Promise.reject(new TypeError('probe: custom protocol refused'));
			}
			return realFetch(...args);
		};
		const first = await invokeRaw('saved_data_dir');
		check(
			'a command still answers once the custom protocol fails',
			first.resolved,
			first.resolved ? '' : first.reason,
		);
		const dialog = await invokeRaw('plugin:dialog|open', { options: {} });
		check(
			'the ACL still refuses an ungranted command',
			!dialog.resolved,
			dialog.resolved ? 'granted' : dialog.reason,
		);
		const s = getUserStorage();
		await s.writeBytes(`${DIR}/pm.bin`, new Uint8Array([0, 255, 7]));
		const back = await s.readBytes(`${DIR}/pm.bin`);
		check('the durable write carries bytes over it', back.join(',') === '0,255,7', back.join(','));
		check(
			'…and every call after the first went by postMessage',
			ipcFetches === 1,
			`${ipcFetches} custom-protocol attempts`,
		);
		say(`   webview: ${navigator.userAgent}`);
	}

	async function navigationAway(): Promise<void> {
		say('\nA navigation away set from script');
		await getUserStorage().write(REPORT, lines.join('\n'));
		window.location.assign('https://example.invalid/probe');
		await pause(4000);
		check(
			'the window is still on the app',
			window.location.protocol !== 'https:' || window.location.hostname !== 'example.invalid',
			window.location.href,
		);
	}

	async function probe(): Promise<void> {
		if (detectPlatform() !== Platform.Desktop) return;
		ran = true;
		const home = await currentDataDir();
		const sep = home.includes('\\') ? '\\' : '/';
		say(`data folder: ${home}`);
		const part = page.url.searchParams.get('part') ?? PART.file;
		if (part === PART.file) await fileAsDataFolder(home, sep);
		else if (part === PART.pick) await pickedFolderReach(home, sep);
		else if (part === PART.question) await questionWindow();
		else if (part === PART.ask) {
			say('\nThe host question, left open');
			const answer = await invokeRaw('table_link_host', {
				name: 'probe',
				relay: { mode: RELAY_MODE.n0 },
				locale: 'en',
			});
			say(`   answered: ${JSON.stringify(answer)}`);
		} else if (part === PART.move) return moveThenSave(home);
		else if (part === PART.linux) {
			await overPostMessage();
			await fileAsDataFolder(home, sep);
			await navigationAway();
		} else if (part === PART.alive) {
			const asked = Date.now();
			await pause(8000);
			check(
				'the page answers a timer after startup',
				Date.now() - asked < 12000,
				`${Date.now() - asked} ms`,
			);
		} else say(`no part named ${part}`);
		const after = await currentDataDir();
		check('the pointer ends where it started', after === home, after);
	}

	onMount(async () => {
		try {
			await probe();
		} catch (e) {
			check('the probe ran to the end', false, String(e));
		}
		await getUserStorage()
			.remove(DIR)
			.catch(() => {});
		say(!ran ? '\nNOT RUN HERE' : failures === 0 ? '\nALL PASSED' : `\n${failures} FAILED`);
		await getUserStorage().write(REPORT, lines.join('\n'));
	});
</script>

<pre>{lines.join('\n')}</pre>
