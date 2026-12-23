<script lang="ts">
	import { _ } from '#lib/i18n/index.ts';
	import CharacterTransferButtons from '../CharacterTransferButtons.svelte';
</script>

<section class="sec-head">
	<h2 data-setting="settings.transfer.title">{$_('settings.transfer.title')}</h2>
	<p class="sec-note">{$_('settings.transfer.blurb')}</p>
</section>
<div class="setting-row">
	<span class="setting-label"></span>
	<div class="setting-options"><CharacterTransferButtons /></div>
</div>
