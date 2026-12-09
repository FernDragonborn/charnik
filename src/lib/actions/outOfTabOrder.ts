/** Keep a pointer grip out of the Tab order when the drag library restores its default. */
export function outOfTabOrder(handle: HTMLElement) {
	const keepOut = () => {
		if (handle.tabIndex !== -1) handle.tabIndex = -1;
	};
	keepOut();
	const watch = new MutationObserver(keepOut);
	watch.observe(handle, { attributes: true, attributeFilter: ['tabindex'] });
	return { destroy: () => watch.disconnect() };
}
