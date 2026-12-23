<script lang="ts">
	// Strict or Free for one section. It says the rule in force there, and lights up when that is the
	// section's own rather than the character's.
	import { _ } from '#lib/i18n/index.ts';
	import { provenance } from '#lib/actions/provenance.ts';
	import {
		isOwnRule,
		isStrictIn,
		toggledOverrides,
		type RuleSection,
	} from '#lib/character/rule-enforcement.ts';
	import { build } from '../build-view-model.svelte';
	const b = build;

	let { section }: { section: RuleSection } = $props();

	const isStrict = $derived(isStrictIn(b.draft, section));
	const isOwn = $derived(isOwnRule(b.draft, section));
	const word = $derived($_(isStrict ? 'build.strict' : 'build.free'));
	const name = $derived($_(`build.rules.section.${section}`));
</script>

<button
	class="pill-btn section-rules"
	class:own={isOwn}
	aria-label={$_('build.rules.sectionLabel', { values: { section: name, rule: word } })}
	use:provenance={$_(isStrict ? 'build.rules.sectionStrict' : 'build.rules.sectionFree', {
		values: { section: name },
	})}
	onclick={() => (b.draft.ruleOverrides = toggledOverrides(b.draft, section))}
>
	{word}
</button>

<style>
	.section-rules {
		flex: none;
	}
	.section-rules.own {
		color: var(--color-good);
		border-color: var(--color-good-line);
		background: var(--color-good-soft);
	}
</style>
