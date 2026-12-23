<script lang="ts">
	// Two-dimensional source filtering (PLAN invariant): a row shows iff its FILE is enabled AND its
	// SOURCE tag is enabled. Lists every loaded source with its files + row counts; each has an
	// independent toggle. Config is persisted + live (isRowActive re-filters the compendium with no
	// reload). Disabling never drops data — re-enabling brings rows straight back.
	import { _ } from '#lib/i18n/index.ts';
	import { content } from '#lib/content/store.svelte.ts';
	import { sourceLabel } from '#lib/content/detail.ts';
	import Icon from '#lib/components/Icon.svelte';
	import InstalledPack from './InstalledPack.svelte';
	import PackProblems from './PackProblems.svelte';
	import { readPacksOnDisk } from './packs-on-disk.svelte.ts';
	import { packConfig } from '#lib/content/packs.svelte.ts';
	import { updates } from '#lib/content/remote/updates.svelte.ts';
	import { sayIfFails } from '#lib/toast/toast.ts';
	import type { Snippet } from 'svelte';
	import {
		sourceConfig,
		setFilesEnabled,
		toggleFile,
		toggleSource,
		filePath as filePathOf,
	} from '#lib/content/sources.svelte.ts';

	const graph = $derived(content.graph);

	// (pack, source) → its files (path → row count), for the grouped list.
	//
	// Grouped by PACK as well as source, because the source tag is self-declared: a pack writes its
	// own `#content-source`, so two packs can claim one tag and a source-only list would fold them
	// into a single row with a single switch. The pack is the folder on disk — the one thing here the
	// app knows rather than believes — so it heads the group and can be switched off on its own.
	const groups = $derived.by(() => {
		const m = new Map<
			string,
			{ key: string; pack: string; source: string; files: Map<string, number> }
		>();
		for (const r of graph?.rows ?? []) {
			const pack = r.root.slice(r.root.lastIndexOf('/') + 1);
			const key = JSON.stringify([pack, r.source]);
			const g = m.get(key) ?? { key, pack, source: r.source, files: new Map<string, number>() };
			const fp = filePathOf(r);
			g.files.set(fp, (g.files.get(fp) ?? 0) + 1);
			m.set(key, g);
		}
		// a registered pack whose tables gave no rows still has a folder to rename, check or delete
		const withRows = new Set([...m.values()].map((g) => g.pack));
		for (const pack of Object.keys(packConfig.packs))
			if (!withRows.has(pack))
				m.set(JSON.stringify([pack, '']), {
					key: JSON.stringify([pack, '']),
					pack,
					source: '',
					files: new Map(),
				});
		return [...m.values()]
			.map((g) => ({
				...g,
				files: [...g.files.entries()]
					.map(([path, count]) => ({ path, count }))
					.sort((a, b) => a.path.localeCompare(b.path)),
			}))
			.sort((a, b) => a.pack.localeCompare(b.pack) || a.source.localeCompare(b.source));
	});

	/** The pack's own actions stand on its first row: a pack may publish under several sources. */
	const packRows = $derived(
		new Set(groups.filter((g, i) => groups[i - 1]?.pack !== g.pack).map((g) => g.key)),
	);
	$effect(() => {
		if (updates.supported) sayIfFails($_('app.actionFailed'), readPacksOnDisk());
	});

	/** A group is OFF when every file in it is off — so the group switch reads the files it governs
	 *  rather than a state of its own, and stays honest when they are toggled one by one. */
	const groupOff = (files: { path: string }[]) => files.every((f) => fileOff(f.path));

	const sourceOff = (s: string) => sourceConfig.disabledSources.includes(s);
	/** What the pack's switch shows: on only while its rows are really shown, whichever of the two
	 *  switches hid them. */
	const shown = (g: { source: string; files: { path: string }[] }) =>
		!sourceOff(g.source) && !groupOff(g.files);
	/** A source hidden everywhere comes back with the first of its packs switched on. */
	function flip(g: { source: string; files: { path: string }[] }): void {
		const on = !shown(g);
		if (on && sourceOff(g.source)) toggleSource(g.source);
		setFilesEnabled(
			g.files.map((f) => f.path),
			on,
		);
	}
	const fileOff = (p: string) => sourceConfig.disabledFiles.includes(p);
	const shortFile = (p: string) => p.split('/').pop() ?? p;

	// Packs start collapsed — the per-file switches are the rare case, the pack switch is the common
	// one, and a dozen packs' worth of files buries it. View state only, not persisted.
	const open = $state<Record<string, boolean>>({});
</script>

<section>
	<header class="sec-head">
		<h2 data-setting="settings.sources.title">{$_('settings.sources.title')}</h2>
		<p class="sec-note">{$_('settings.sources.blurb')}</p>
	</header>

	{#if !graph}
		<p class="muted">{$_('settings.health.loading')}</p>
	{:else}
		{#each groups as g (g.key)}
			{@const entry = packConfig.packs[g.pack]}
			{#snippet row(menu?: Snippet)}
				<div class="source-head">
					<!-- governs THIS pack's files only; the source tag next to it is what the pack calls
					     itself, and its own switch below still covers every pack that claims it -->
					{#if g.files.length}
						<button
							class="toggle"
							class:on={shown(g)}
							role="switch"
							aria-checked={shown(g)}
							aria-label={$_('settings.sources.togglePack', { values: { pack: g.pack } })}
							onclick={() => flip(g)}
						>
							<span class="knob"></span>
						</button>
					{/if}
					<button
						class="source-name"
						aria-expanded={open[g.key] ?? false}
						onclick={() => (open[g.key] = !open[g.key])}
					>
						<span class="chevron">
							<Icon name={open[g.key] ? 'chevron-down' : 'chevron-right'} size={13} />
						</span>{g.source ? sourceLabel(g.source) : g.pack}
					</button>
					{#if g.source || entry?.pinned}
						<span class="source-tags">
							{#if g.source}<span class="source-tag">{g.pack}</span>{/if}
							{#if entry?.pinned}<span class="source-tag">{$_('settings.packs.pinned')}</span>{/if}
						</span>
					{/if}
					<span class="source-count">
						{$_('settings.sources.fileCount', {
							values: {
								on: sourceOff(g.source) ? 0 : g.files.filter((f) => !fileOff(f.path)).length,
								total: g.files.length,
							},
						})}
					</span>
					{@render menu?.()}
				</div>
			{/snippet}
			<div class="source" class:off={!shown(g)}>
				{#if entry && updates.supported && packRows.has(g.key)}
					<InstalledPack pack={g.pack} {entry} expanded={open[g.key] ?? false}>
						{#snippet head(menu)}{@render row(menu)}{/snippet}
					</InstalledPack>
				{:else}
					{@render row()}
				{/if}
				{#if open[g.key]}
					<div class="files">
						{#each g.files as f (f.path)}
							<div class="file" class:off={fileOff(f.path) || sourceOff(g.source)}>
								<button
									class="toggle small"
									class:on={!fileOff(f.path)}
									role="switch"
									aria-checked={!fileOff(f.path)}
									aria-label={$_('settings.sources.toggleFile', { values: { file: f.path } })}
									disabled={sourceOff(g.source)}
									onclick={() => toggleFile(f.path)}
								>
									<span class="knob"></span>
								</button>
								<span class="file-name">{shortFile(f.path)}</span>
								<span class="file-count">{f.count}</span>
							</div>
						{/each}
					</div>
				{/if}
			</div>
		{/each}
		{#if updates.supported}<PackProblems />{/if}
	{/if}
</section>

<style>
	.source {
		border: var(--border-thin) solid var(--color-border);
		border-radius: var(--radius-md);
		margin-bottom: var(--space-2-5);
	}
	.source-head {
		display: flex;
		align-items: center;
		gap: var(--space-2-5);
		padding: var(--space-2-5) var(--space-3);
		background: var(--color-surface-2);
		border-radius: var(--radius-md);
	}
	/* the name doubles as the expand/collapse control (same chev+label pattern as the play panels) */
	.source-name {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		font-family: var(--font-display);
		font-weight: 600;
		font-size: var(--font-size-body);
		color: var(--color-text);
		background: transparent;
		border: 0;
		padding: var(--space-1) var(--space-1-5) var(--space-1) var(--space-1);
		border-radius: var(--radius-sm);
		cursor: pointer;
	}
	.source-name:hover {
		background: var(--color-surface);
	}
	.source-name,
	.source-count {
		white-space: nowrap;
	}
	.source-tags {
		display: inline-flex;
		gap: var(--space-2-5);
	}
	.source-tag {
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
	}
	.source-count {
		margin-inline-start: auto;
		font-size: var(--font-size-xs);
		color: var(--color-text-muted);
	}
	/* a phone gives the pack's folder and its state a line of their own, under the name */
	@media (max-width: 640px) {
		.source-head {
			flex-wrap: wrap;
			row-gap: 0;
		}
		.source-tags {
			order: 1;
			flex-basis: 100%;
		}
	}
	.source.off .source-name {
		color: var(--color-text-muted);
	}
	.files {
		padding: var(--space-1-5) var(--space-3) var(--space-2-5) 40px;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.file {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-1) 0;
	}
	.file-name {
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		color: var(--color-text);
	}
	.file.off .file-name {
		color: var(--color-text-muted);
		text-decoration: line-through;
	}
	.file-count {
		margin-inline-start: auto;
		font-family: var(--font-mono);
		font-size: var(--font-size-micro);
		color: var(--color-text-muted);
	}
	/* toggle switch (mirrors the global .toggle-track pattern; local so the settings page owns sizing) */
	.toggle {
		width: var(--size-8-5);
		height: var(--size-5);
		flex: none;
		border-radius: var(--radius-full);
		border: var(--border-thin) solid var(--color-border-strong);
		background: var(--color-surface);
		position: relative;
		cursor: pointer;
		padding: 0;
	}
	.toggle.small {
		width: var(--size-7);
		height: var(--size-4);
	}
	.toggle .knob {
		position: absolute;
		top: 1px;
		inset-inline-start: 1px;
		width: var(--size-4);
		height: var(--size-4);
		border-radius: 50%;
		background: var(--color-text-muted);
		transition:
			left 0.12s,
			background 0.12s;
	}
	.toggle.small .knob {
		width: var(--size-3);
		height: var(--size-3);
	}
	.toggle.on {
		background: var(--color-good-soft);
		border-color: var(--color-good);
	}
	.toggle.on .knob {
		inset-inline-start: 15px;
		background: var(--color-good);
	}
	.toggle.small.on .knob {
		inset-inline-start: var(--space-3);
	}
	.toggle:disabled {
		opacity: 0.4;
		cursor: default;
	}
</style>
