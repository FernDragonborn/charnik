/**
 * A finger has no hover, yet a tap leaves the browser's `:hover` stuck on what it pressed — a row
 * stays lit, a hover-only reveal stays out, until the next tap lands somewhere else. So every rule
 * whose selector names `:hover`, in the global sheets and in each component's style alike, is kept
 * to a screen whose pointer can hover: wrapped in `@media (hover: hover)` here, at build time, so no
 * new rule can forget it.
 *
 * A selector list is split: `.a:hover, .a:focus-visible` keeps its focus half for the keyboard on
 * every screen. A rule already under a media query that names `hover` has decided for itself and is
 * left alone. `:hover` anywhere in a selector counts — inside `:has()`, `:is()` and `:not()` too —
 * so a rest state written as `:not(:hover)` is a pointer's rest state as well.
 *
 * Written here rather than taken from npm: the package that does this hangs the build forever on
 * `:has(.x:hover)` and skips `:is()` and `:not()`. This walks the tree once and never revisits
 * what it wrapped.
 */
const NAMES_HOVER = /:hover(?![-\w])/;
const HOVER_MEDIA = /\bhover\b/;

/**
 * @param {import('postcss').Container | import('postcss').Document} at
 * @returns {at is import('postcss').AtRule}
 */
const isAtRule = (at) => at.type === 'atrule';

/** @param {import('postcss').Node} node */
const underHoverMedia = (node) => {
	for (let at = node.parent; at; at = at.parent)
		if (isAtRule(at) && at.name === 'media' && HOVER_MEDIA.test(at.params)) return true;
	return false;
};

/** @returns {import('postcss').Plugin} */
export function hoverOnlyWherePointerHovers() {
	return {
		postcssPlugin: 'hover-only-where-a-pointer-hovers',
		Once(root, { AtRule }) {
			root.walkRules((rule) => {
				if (!NAMES_HOVER.test(rule.selector) || underHoverMedia(rule)) return;
				const hovering = rule.selectors.filter((s) => NAMES_HOVER.test(s));
				const rest = rule.selectors.filter((s) => !NAMES_HOVER.test(s));
				let wrapped = rule;
				if (rest.length) {
					wrapped = rule.cloneAfter({ selectors: hovering });
					rule.selectors = rest;
				}
				const media = new AtRule({ name: 'media', params: '(hover: hover)' });
				wrapped.replaceWith(media);
				media.append(wrapped);
			});
		},
	};
}
hoverOnlyWherePointerHovers.postcss = true;
