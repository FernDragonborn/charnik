<script lang="ts">
	// A row of tabs drawn as a segmented switch: one Tab stop, the arrows walk it and open what they
	// reach. The panel it opens is the caller's, labelled by `controls`.
	import { walkInlineOptions } from '#lib/util/option-walk.ts';

	let {
		ids,
		active,
		label,
		labelOf,
		idPrefix,
		controls,
		onpick,
	}: {
		ids: readonly string[];
		active: string;
		label: string;
		labelOf: (id: string) => string;
		/** Each tab's element id is this plus its own id, so a panel can name the tab it belongs to. */
		idPrefix: string;
		controls: string;
		onpick: (id: string) => void;
	} = $props();

	function walk(event: KeyboardEvent): void {
		walkInlineOptions(event, {
			ids: [...ids],
			previewId: active,
			onpreview: (next) => {
				if (!ids.includes(next)) return;
				onpick(next);
				document.getElementById(`${idPrefix}${next}`)?.focus();
			},
		});
	}
</script>

<div class="segment-group segment-tabs" role="tablist" aria-label={label}>
	{#each ids as id (id)}
		<button
			type="button"
			role="tab"
			id={`${idPrefix}${id}`}
			class:on={active === id}
			aria-selected={active === id}
			aria-controls={controls}
			tabindex={active === id ? 0 : -1}
			onclick={() => onpick(id)}
			onkeydown={walk}
		>
			{labelOf(id)}
		</button>
	{/each}
</div>

<style>
	.segment-tabs {
		align-self: flex-start;
	}
	.segment-tabs button {
		white-space: nowrap;
		padding: var(--space-1) var(--space-2-5);
		font-size: var(--font-size-xs);
	}
	/* under a finger the tabs share the width, each a finger's height (P8), so a long name keeps one
	   line at 320 */
	@media (pointer: coarse) {
		.segment-tabs {
			align-self: stretch;
		}
		.segment-tabs button {
			flex: 1 1 auto;
			min-height: var(--size-touch);
			padding-inline: var(--space-2);
			text-align: center;
		}
	}
</style>
