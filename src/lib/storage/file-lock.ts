/**
 * One read-then-write of a file at a time, across every tab of the app. Two tabs of the web demo are
 * two pages over one IndexedDB, so a queue in one page's memory orders nothing between them; a Web
 * Lock does, and the desktop webview has it too. Where there is none (node tests), the same order is
 * kept within the page.
 */
const pageQueues = new Map<string, Promise<unknown>>();

export function withFileLock<T>(path: string, task: () => Promise<T>): Promise<T> {
	const name = `charnik-file:${path}`;
	if (typeof navigator !== 'undefined' && navigator.locks)
		return navigator.locks.request(name, task);
	const prior = pageQueues.get(name) ?? Promise.resolve();
	const next = prior.catch(() => {}).then(task);
	pageQueues.set(name, next);
	void next
		.finally(() => {
			if (pageQueues.get(name) === next) pageQueues.delete(name);
		})
		.catch(() => {});
	return next;
}
