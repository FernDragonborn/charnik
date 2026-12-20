/*
 * A new deploy of the web demo, waiting. The offline shell (`src/service-worker/`) installs it beside
 * the running one and hands over only when asked, so a page never meets another deploy's chunks; a
 * tab nobody closes would keep the old one forever. Asked here: a standing notice says the new
 * version is in, and its Update saves what is pending, lets the new one take over and reloads. It
 * never reloads on its own — the player may be in the middle of typing their hit points.
 */
import { flushPendingWrites } from '#lib/content/reload.ts';
import { logger } from '#lib/diag/logger.ts';
import { t } from '#lib/i18n/index.ts';
import { toast } from '#lib/toast/toast.ts';
import { errText } from '#lib/util/format.ts';
import { TAKE_OVER } from './web-update-message.ts';

const NOTICE_ID = 'web-update';

/** Offer the waiting version now and whenever one finishes installing; ask for one on every return. */
export function offerWebUpdates(registration: ServiceWorkerRegistration): void {
	const offer = (): void => {
		// with no controller this is the first install, not an update: nothing old is running
		if (!registration.waiting || !navigator.serviceWorker.controller) return;
		toast(t('update.webReady'), {
			id: NOTICE_ID,
			duration: Infinity,
			action: { label: t('update.ready'), onClick: () => void takeUpdate(registration) },
		});
	};
	offer();
	registration.addEventListener('updatefound', () => {
		const installing = registration.installing;
		installing?.addEventListener('statechange', () => {
			if (installing.state === 'installed') offer();
		});
	});
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState !== 'visible') return;
		registration.update().catch((e: unknown) => {
			// offline, most often: the check runs again on the next return
			logger.info('the update check did not reach the site', { error: errText(e) });
		});
	});
}

async function takeUpdate(registration: ServiceWorkerRegistration): Promise<void> {
	if (!(await flushPendingWrites())) {
		toast(t('character.notSaved'), { description: t('character.reloadHeld') });
		return;
	}
	navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
		once: true,
	});
	registration.waiting?.postMessage(TAKE_OVER);
}
