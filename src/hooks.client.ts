import { z } from 'zod';
import { dev } from '$app/env';
import { detectPlatform, Platform } from '#lib/storage/platform.ts';
import { BASE_PATH } from '#lib/config/base-path.ts';
import { logger } from '#lib/diag/logger.ts';
import { errText } from '#lib/util/format.ts';

// Both policies the page runs under forbid eval, so zod's compiled parsers are never available;
// saying so up front stops it probing with `Function('')`, which each policy reports as a violation.
z.config({ jitless: true });

// the offline shell (`src/service-worker/`); not in dev, where a cached shell hides every edit
if (!dev && detectPlatform() === Platform.Web && 'serviceWorker' in navigator)
	navigator.serviceWorker
		.register(`${BASE_PATH}/service-worker.js`, { type: 'module' })
		.catch((e: unknown) => {
			logger.warn('the offline shell did not register', { error: errText(e) });
		});
