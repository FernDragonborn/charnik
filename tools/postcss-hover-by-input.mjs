/**
 * A finger has no hover, yet a tap leaves the browser's `:hover` stuck on what it pressed — a row
 * stays lit, a hover-only reveal stays out, until the next tap lands somewhere else. So every rule
 * whose selector names `:hover`, in the global sheets and in each component's style alike, is
 * rewritten here, at build time, to light only while a pointer that hovers is the one in use — no
 * rule writes this by hand, and none can forget it. A hover rule becomes two:
 *
 *   @media (hover: hover) { :where(html:not([data-input='finger'])) .a:hover {…} }
 *   :where(html[data-input='mouse']) .a:hover {…}
 *
 * The first is a screen whose primary pointer hovers, unless a finger made the last press — a
 * touchscreen laptop just tapped, or a phone that claims a hover it has not got. The second is any
 * screen a mouse is moving on: a tablet with a mouse joined. `data-input` is `inputModality`'s
 * (`src/lib/stores/input-modality.svelte.ts`); before it is written the first rule stands alone, so a
 * desktop hovers from its first frame. `:where()` adds no specificity, so a rule's place in the
 * cascade is what it was.
 *
 * A selector list is split: `.a:hover, .a:focus-visible` keeps its focus half for the keyboard on
 * every screen. A rule already under a media query that names `hover` has decided for itself and is
 * left alone. `:hover` anywhere in a selector counts — inside `:has()`, `:is()` and `:not()` too —
 * so a rest state written as `:not(:hover)` is a pointer's rest state as well.
 *
 * Written here rather than taken from npm: the package that wraps hover rules hangs the build forever
 * on `:has(.x:hover)` and skips `:is()` and `:not()`, and none follows the input in use. This walks
 * the tree once and never revisits what it wrote.
 */
const NAMES_HOVER = /:hover(?![-\w])/;
const HOVER_MEDIA = /\bhover\b/;
/** A selector that starts AT the root takes the condition on that compound, not above it. */
const STARTS_AT_ROOT = /^(html|:root)(?![-\w])/;

/** The `data-input` values the rules read — `INPUT` in `input-modality.svelte.ts`, held equal by a test. */
export const HOVER_INPUT = { finger: 'finger', mouse: 'mouse' };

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

/**
 * @param {string} selector
 * @param {string} condition an attribute test on `<html>`
 */
const onlyWhen = (selector, condition) =>
	STARTS_AT_ROOT.test(selector)
		? selector.replace(STARTS_AT_ROOT, `$1:where(${condition})`)
		: `:where(html${condition}) ${selector}`;

/** @returns {import('postcss').Plugin} */
export function hoverByInput() {
	return {
		postcssPlugin: 'hover-by-input',
		Once(root, { AtRule }) {
			/** @type {WeakSet<import('postcss').Rule>} */
			const written = new WeakSet();
			root.walkRules((rule) => {
				if (written.has(rule) || !NAMES_HOVER.test(rule.selector) || underHoverMedia(rule)) return;
				const hovering = rule.selectors.filter((s) => NAMES_HOVER.test(s));
				const rest = rule.selectors.filter((s) => !NAMES_HOVER.test(s));
				const byMouse = rule.cloneAfter({
					selectors: hovering.map((s) => onlyWhen(s, `[data-input='${HOVER_INPUT.mouse}']`)),
				});
				const byHoveringScreen = rule.clone({
					selectors: hovering.map((s) => onlyWhen(s, `:not([data-input='${HOVER_INPUT.finger}'])`)),
				});
				written.add(byMouse);
				const media = new AtRule({ name: 'media', params: '(hover: hover)' });
				media.append(byHoveringScreen);
				byMouse.before(media);
				if (rest.length) rule.selectors = rest;
				else rule.remove();
			});
		},
	};
}
hoverByInput.postcss = true;
