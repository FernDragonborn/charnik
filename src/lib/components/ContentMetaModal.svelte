<script lang="ts">
	// Full-screen, dark-backdrop modal that reviews content files with missing metadata (DATA-VER-1).
	// Required human fields (source / license) + offered optional fields (systems / url / author…) get
	// inline widgets; machine-fillable keys (id / hash / updated-at / schema) are a reassuring "we'll
	// add these" FYI. Presentation only — detection + write-back live in the loader (thin-component).
	import { untrack } from 'svelte';
	import { _ } from '#lib/i18n/index.ts';
	import { submitOnEnter } from '#lib/actions/submitOnEnter.ts';
	import DialogShell from './DialogShell.svelte';
	import { EDITABLE_KEYS, OPTIONAL_KEYS } from '#lib/content/meta.ts';
	import { SYSTEMS } from '#lib/rules/pipeline.ts';
	import type { FilledMeta, MetaIssue, MetaKey } from '#lib/content/meta.ts';
	let {
		issues,
		onFillAndSave,
		onSkip,
		onNeverAsk,
	}: {
		issues: MetaIssue[];
		onFillAndSave: (fills: FilledMeta) => void;
		onSkip: () => void;
		onNeverAsk: () => void;
	} = $props();

	const LICENSES = ['CC-BY-4.0', 'CC-BY-SA-4.0', 'CC0-1.0', 'MIT'];
	const EDITIONS = SYSTEMS;

	const isCustomLicense = (v: string | undefined) => !!v && !LICENSES.includes(v);
	// text/select field values already declared by the file (everything editable except systems).
	// Built by walking the KEY list rather than the object, so the payload is typed by `MetaKey` all
	// the way to the writer instead of being cast back into one there.
	const initText = (i: MetaIssue): Partial<Record<MetaKey, string>> => {
		const out: Partial<Record<MetaKey, string>> = {};
		for (const k of EDITABLE_KEYS) {
			const v = i.values[k];
			if (k !== 'systems' && v !== undefined) out[k] = v;
		}
		return out;
	};
	const initSystems = (i: MetaIssue): string[] =>
		(i.values.systems ?? '')
			.split(',')
			.map((s) => s.trim())
			.filter(Boolean);

	// per-file draft state — snapshotted at open and PRE-FILLED from whatever the file already declares
	// (the issue set is fixed then; untrack silences the "captures initial value" reactivity warning).
	const fills = $state<FilledMeta>(
		untrack(() => Object.fromEntries(issues.map((i) => [i.file, initText(i)]))),
	);
	const sysSel = $state<Record<string, string[]>>(
		untrack(() => Object.fromEntries(issues.map((i) => [i.file, initSystems(i)]))),
	);
	// which files have the license set to a free-typed custom value (vs one of the preset cards)
	const licCustom = $state<Record<string, boolean>>(
		untrack(() =>
			Object.fromEntries(issues.map((i) => [i.file, isCustomLicense(i.values.license)])),
		),
	);

	const keyLabel = (k: MetaKey) => $_(`contentMeta.keys.${k}`);
	const isUrl = (k: MetaKey) => k === 'url' || k === 'author_url';
	function keyPlaceholder(k: MetaKey): string {
		if (k === 'source') return $_('contentMeta.sourcePlaceholder');
		return isUrl(k) ? $_('contentMeta.urlPlaceholder') : $_('contentMeta.authorPlaceholder');
	}

	function setLicense(file: string, value: string) {
		const fill = fills[file];
		if (fill) fill.license = value;
		licCustom[file] = false;
	}
	function pickCustomLicense(file: string) {
		licCustom[file] = true;
		const fill = fills[file];
		if (fill) fill.license = '';
	}

	function save() {
		// fold the systems checkbox selection into the payload before handing it up
		const payload: FilledMeta = {};
		for (const issue of issues) {
			const f = issue.file;
			const entry: FilledMeta[string] = { ...fills[f] };
			const sys = sysSel[f];
			if (sys?.length) entry.systems = sys.join(',');
			payload[f] = entry;
		}
		onFillAndSave(payload);
	}
</script>

<DialogShell
	titleId="cm-title"
	title={$_('contentMeta.title')}
	subtitle={$_('contentMeta.subtitle')}
	width="min(760px, calc(100vw - 2 * var(--space-4)))"
	onDismiss={onSkip}
>
	<div class="dialog-body files" use:submitOnEnter={() => void save()}>
		{#each issues as issue (issue.file)}
			{@const fill = fills[issue.file]}
			<section class="dialog-card file">
				<h3 class="file-name">{issue.file}</h3>

				<span class="dialog-label section-label">{$_('contentMeta.needFromYou')}</span>
				{#if fill}
					<div class="fields">
						{#each EDITABLE_KEYS as key (key)}
							{@const optional = OPTIONAL_KEYS.includes(key)}
							<div class="field" class:wide={key === 'license'}>
								<span class="field-label" class:optional-tag={optional}>
									{keyLabel(key)}{#if optional}<span class="optional-label">
											{$_('contentMeta.optional')}</span
										>{/if}
								</span>

								{#if key === 'license'}
									<div class="lic-list" role="radiogroup" aria-label={keyLabel(key)}>
										{#each LICENSES as lic (lic)}
											<button
												type="button"
												class="license-card"
												role="radio"
												aria-checked={!licCustom[issue.file] && fill.license === lic}
												class:selected={!licCustom[issue.file] && fill.license === lic}
												onclick={() => setLicense(issue.file, lic)}
											>
												<span class="lic-id">{lic}</span>
												<span class="lic-desc">{$_(`contentMeta.licenses.${lic}`)}</span>
											</button>
										{/each}
										<button
											type="button"
											class="license-card"
											role="radio"
											aria-checked={licCustom[issue.file]}
											class:selected={licCustom[issue.file]}
											onclick={() => pickCustomLicense(issue.file)}
										>
											<span class="lic-id">{$_('contentMeta.customLicense')}</span>
										</button>
										{#if licCustom[issue.file]}
											<input
												class="field-input"
												type="text"
												bind:value={fill.license}
												placeholder={$_('contentMeta.customLicensePlaceholder')}
											/>
										{/if}
									</div>
								{:else if key === 'systems'}
									<div class="checks">
										{#each EDITIONS as ed (ed)}
											<label class="check">
												<input type="checkbox" value={ed} bind:group={sysSel[issue.file]} />
												{ed}
											</label>
										{/each}
									</div>
								{:else}
									<input
										class="field-input"
										type={isUrl(key) ? 'url' : 'text'}
										bind:value={fill[key]}
										placeholder={keyPlaceholder(key)}
									/>
								{/if}
							</div>
						{/each}
					</div>
				{/if}

				{#if issue.missingAuto.length}
					<div class="auto">
						<span class="dialog-label">{$_('contentMeta.willAutofill')}</span>
						<span class="chips">
							{#each issue.missingAuto as key (key)}
								<span class="autofill-chip">{keyLabel(key)}</span>
							{/each}
						</span>
					</div>
				{/if}
			</section>
		{/each}
	</div>

	<footer class="dialog-foot">
		<button class="btn ghost" onclick={onNeverAsk}>{$_('contentMeta.neverAsk')}</button>
		<span class="dialog-spacer"></span>
		<button class="btn ghost" onclick={onSkip}>{$_('contentMeta.skip')}</button>
		<button class="btn primary" onclick={save}>{$_('contentMeta.fillAndSave')}</button>
	</footer>
</DialogShell>

<style>
	/* base look = global .dialog-body / .dialog-card; only the wider gap is local */
	.files {
		gap: var(--space-4);
	}
	.file-name {
		font-family: var(--font-mono);
		font-size: var(--font-size-sm);
		color: var(--color-text);
		margin: 0 0 var(--space-3);
	}
	.section-label {
		display: block;
		margin-bottom: var(--space-2);
	}
	.fields {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		flex: 1 1 220px;
	}
	.field.wide {
		flex-basis: 100%;
	}
	.field-label {
		font-size: var(--font-size-sm);
		color: var(--color-accent-bright);
		font-weight: 600;
	}
	.field-label.optional-tag {
		color: var(--color-text);
	}
	.optional-label {
		color: var(--color-text-muted);
		font-weight: 400;
	}
	.field-input {
		background: var(--color-bg);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-sm);
		padding: var(--space-2) var(--space-3);
		color: var(--color-text);
		font-size: var(--font-size-md);
		outline: none;
	}
	.field-input:focus {
		border-color: var(--color-accent);
	}
	.lic-list {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.license-card {
		display: flex;
		flex-direction: column;
		gap: var(--space-0-5);
		text-align: start;
		padding: var(--space-2) var(--space-3);
		background: var(--color-bg);
		border: var(--border-thin) solid var(--color-border-strong);
		border-radius: var(--radius-sm);
		cursor: pointer;
		color: var(--color-text);
	}
	.license-card:hover {
		border-color: var(--color-border-strong);
		background: var(--color-surface);
	}
	.license-card.selected {
		border-color: var(--color-accent);
		background: var(--color-accent-soft);
	}
	.lic-id {
		font-family: var(--font-mono);
		font-size: var(--font-size-sm);
		font-weight: 600;
	}
	.license-card.selected .lic-id {
		color: var(--color-accent-bright);
	}
	.lic-desc {
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}
	.checks {
		display: flex;
		gap: var(--space-4);
		align-items: center;
		padding: var(--space-1) 0;
	}
	.check {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--color-text);
		font-size: var(--font-size-md);
		cursor: pointer;
	}
	.auto {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-2) var(--space-3);
		margin-top: var(--space-4);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.autofill-chip {
		font-family: var(--font-mono);
		font-size: var(--font-size-xs);
		color: var(--color-good);
		background: var(--color-good-soft);
		border-radius: var(--radius-full);
		padding: var(--space-0-5) var(--space-2-5);
	}
	/* .btn / .btn.ghost / .btn.primary are shared globals in styles/components.css */
</style>
