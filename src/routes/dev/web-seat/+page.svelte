<script lang="ts">
	// DEV-ONLY PROBE — the web table seat, page → worker → wasm (`internals/table-link.md` ▸ A seat
	// in a browser). Needs the seat's wasm in `static/table-seat/` (`tooling.md` ▸ the browser seat).
	// With no `?invite=` it asks the seat to join with no invitation and expects `bad_invite`. With
	// `?invite=<invitation>&name=<name>` it joins for real, shows the code to read to the GM and
	// lists every event the table sends.
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { webTableLink } from '#lib/table-link/web.ts';
	import { SEATING, UNAVAILABLE } from '#lib/table-link/types.ts';

	let lines = $state<string[]>([]);
	const say = (line: string): void => {
		lines = [...lines, line];
	};

	onMount(async () => {
		say(`wasm present: ${await webTableLink.available()}`);
		const invite = page.url.searchParams.get('invite');
		const name = page.url.searchParams.get('name') ?? 'Probe';
		const started = performance.now();
		const seating = await webTableLink.join({
			invite: invite ?? 'not an invitation',
			name,
			locale: 'en',
		});
		say(`join answered in ${Math.round(performance.now() - started)} ms`);
		if (seating.status !== SEATING.seated) {
			say(`refused: ${seating.reason}`);
			if (!invite) say(seating.reason === UNAVAILABLE.badInvite ? 'ALL PASSED' : 'FAILED');
			return;
		}
		say(`seated — read this code to the GM: ${seating.seat.code}`);
		await seating.seat.subscribe((event) => say(`event: ${JSON.stringify(event)}`));
	});
</script>

<pre>{lines.join('\n')}</pre>
