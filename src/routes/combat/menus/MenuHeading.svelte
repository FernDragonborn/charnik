<script lang="ts">
	// The title of a combat menu with its close button.
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { _ } from '#lib/i18n/index.ts';

	let { onclose, children }: { onclose: () => void; children: Snippet } = $props();
</script>

<div class="popup-heading eyebrow">
	{@render children()}
	<button class="icon-button" onclick={onclose}>
		<Icon name="x" size={13} label={$_('combat.menu.close')} />
	</button>
</div>
