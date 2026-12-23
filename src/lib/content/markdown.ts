// Render user-owned CSV prose (Markdown and/or raw HTML) to a SANITIZED HTML string.
// Content is user-authored (homebrew CSVs), so it may carry injected <script>/on*/javascript: —
// marked parses it, then DOMPurify strips anything that could run. The single source of this
// pipeline: both the compendium article body (ArticleProse) and the combat effect ⓘ text
// (PanelCard) go through here so formatting + sanitization stay identical (UBUG-7).
import DOMPurify from 'dompurify';
import { marked } from 'marked';

/** The classes the renderer below adds itself — the only ones prose may carry. */
const RENDERER_CLASSES: readonly string[] = ['prose-break', 'prose-table-scroll'];

/**
 * What prose may NOT carry, on top of DOMPurify's defaults. The defaults stop script; they keep
 * markup that deceives — a `<form>` posting a typed password to a stranger, a `<style>` element or a
 * `style` attribute drawing over the app's own dialogs — and that is as much a way to hurt a reader
 * as code is. Prose needs none of it: emphasis, lists, tables and links are the whole vocabulary.
 *
 * `data-*` goes because the app's own scripts read data attributes and prose has no business
 * setting one. `srcset` goes whole: it is a list of sources, and the rule about sources below is
 * about one. `background` goes whole too: DOMPurify keeps the legacy attribute, a browser still
 * fetches it as an image on a table or a cell, and prose has no use for a picture behind a table.
 */
const PROSE_POLICY = {
	FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'option'],
	// `id` and `name` too: an element carrying one shadows the `window.<name>` the app's own script reads
	FORBID_ATTR: ['style', 'srcset', 'background', 'id', 'name'],
	ALLOW_DATA_ATTR: false,
};

/** The attributes that make an element FETCH something. A link's `href` is not one: following it is
 *  the reader's own act, and `util/links.ts` decides where it opens. */
const FETCHING_ATTRIBUTES: readonly string[] = ['src', 'poster', 'href', 'xlink:href'];
const LINK_TAG = 'A';

/** May prose load this? Only what travels with the page: an inline `data:` image, or a path on the
 *  app's own origin. A remote source is a request to a stranger's server the moment the row is read
 *  — who opened which article, and when — whatever the page's CSP says today. */
function isOwnSource(value: string): boolean {
	const url = value.trim();
	if (/^data:/i.test(url)) return true;
	try {
		return new URL(url, window.location.href).origin === window.location.origin;
	} catch {
		// not a URL the browser can resolve, so not one it can fetch either
		return false;
	}
}

// One hook for the two rules a tag or attribute list cannot say: a class is kept only if the
// renderer wrote it, and a fetching attribute only if what it names is the page's own.
if (DOMPurify.isSupported)
	DOMPurify.addHook('uponSanitizeAttribute', (node, data) => {
		if (data.attrName === 'class') {
			const kept = data.attrValue.split(/\s+/).filter((name) => RENDERER_CLASSES.includes(name));
			data.attrValue = kept.join(' ');
			data.keepAttr = kept.length > 0;
		} else if (FETCHING_ATTRIBUTES.includes(data.attrName) && node.nodeName !== LINK_TAG) {
			data.keepAttr = isOwnSource(data.attrValue);
		}
	});

const sanitize = (html: string): string => DOMPurify.sanitize(html, PROSE_POLICY);

/** How deep prose may nest — blockquote markers, list markers, or indentation in steps of four — before
 *  it is shown as plain text. `marked` recurses once per level, so a cell nested thousands deep
 *  overflows the stack and takes the page with it; no SRD prose comes near this. */
const MAX_PROSE_NESTING = 16;
/** A run of one emphasis character longer than this is literal text: `marked` scans such a run for
 *  delimiters in time that grows faster than its length. */
const MAX_EMPHASIS_RUN = 32;

/** How many emphasis characters one block of prose may hold, and how many cells its table may come to
 *  (its widest line by its lines, since `marked` fills every row up to the header's width), before the
 *  cell is shown as plain text. `marked` pairs each closing mark by walking back over the ones before
 *  it, so sixty thousand characters of `*a_` hold the page for a minute, and thirty of a table do for
 *  nine seconds. The densest SRD block holds a few hundred of either. */
const MAX_BLOCK_EMPHASIS = 600;
/** A cell longer than this, its embedded images apart, is plain text: what `marked` and the sanitiser
 *  still do in more than linear time (a run of spaces, entities after a bare link, tags that never
 *  close) stays about a second below it. The longest SRD article is a quarter of it. */
const MAX_PROSE_LENGTH = 32 * 1024;
const EMBEDDED_IMAGE = /data:image\/[\w+.-]+;base64,[\w+/=]+/g;
/** What stands for an embedded image while `marked` reads: WebKit takes seconds over the image's own
 *  hundreds of thousands of characters, which say nothing to a parser. */
const IMAGE_STAND_IN = 'data:image/embedded-';
const STAND_INS = new RegExp(`${IMAGE_STAND_IN}(\\d+)`, 'g');
const MAX_BLOCK_CELLS = 20_000;

const countOf = (text: string, chars: string): number => {
	let count = 0;
	for (const char of text) if (chars.includes(char)) count++;
	return count;
};

/** Is some block, the prose between two blank lines, denser than `marked` reads in good time? */
function isTooDense(md: string): boolean {
	let emphasis = 0;
	let lines = 0;
	let widest = 0;
	for (const line of md.split('\n')) {
		if (!line.trim()) {
			emphasis = lines = widest = 0;
			continue;
		}
		emphasis += countOf(line, '*_~');
		lines += 1;
		widest = Math.max(widest, countOf(line, '|'));
		if (emphasis > MAX_BLOCK_EMPHASIS || widest * lines > MAX_BLOCK_CELLS) return true;
	}
	return false;
}

/** A line's container prefix — the `>`, list markers and spaces before its text. */
const CONTAINER_PREFIX = /^(?:[ \t]*(?:>|[-*+](?=[ \t])|\d{1,9}[.)](?=[ \t])))+/;

function nestsTooDeep(md: string): boolean {
	for (const line of md.split('\n')) {
		const indent = /^[ \t]*/.exec(line)?.[0].length ?? 0;
		if (indent > MAX_PROSE_NESTING * 4) return true;
		const prefix = CONTAINER_PREFIX.exec(line)?.[0] ?? '';
		if (prefix.replace(/[ \t]|\d/g, '').length > MAX_PROSE_NESTING) return true;
	}
	return false;
}

/** Emphasis runs past the limit become entities, which `marked` passes through as the characters. */
const longEmphasisRun = new RegExp(`([*_~])\\1{${MAX_EMPHASIS_RUN},}`, 'g');
const literalRun = (run: string): string =>
	[...run].map((char) => `&#${char.charCodeAt(0)};`).join('');

/** Prose `marked` cannot be trusted with, shown as what it is: its text, escaped, line for line. */
const asPlainText = (md: string): string =>
	md.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').split('\n').join('<br>');

/** Run `marked` on prose it can be trusted with, else show it as plain text. A throw is caught too:
 *  one row's prose must not take the article down with it. */
function parseBounded(md: string, parse: (md: string) => string): string {
	const images: string[] = [];
	const text = md.replace(EMBEDDED_IMAGE, (image) => `${IMAGE_STAND_IN}${images.push(image) - 1}`);
	if (text.length > MAX_PROSE_LENGTH || nestsTooDeep(text)) return asPlainText(md);
	const calm = text.replace(longEmphasisRun, literalRun);
	if (isTooDense(calm)) return asPlainText(md);
	try {
		return parse(calm).replace(STAND_INS, (standIn, at) => images[Number(at)] ?? standIn);
	} catch {
		return asPlainText(md);
	}
}

// Some content mixes Markdown with raw HTML tables. marked won't process Markdown that sits
// inside/right after an HTML block, so: force blank lines around <table> (so the following text
// parses as Markdown), then mop up emphasis left literal inside table cells.
export function renderContentMarkdown(md: string): string {
	// the lookbehind starts a run of newlines only at its first one: without it every newline of a long
	// run started a scan to the run's end, quadratic in its length
	const spaced = md.replace(/(?<!\n)\n*(<table>)/g, '\n\n$1').replace(/(<\/table>)\n*/g, '$1\n\n');
	// breaks: a single newline → <br>. CSV cells (condition/item/feat text) use `•` + hard newlines
	// for line-per-bullet layout that isn't Markdown list syntax; without this they'd collapse to one
	// line. Paragraphs stay blank-line separated, so prose is unaffected.
	let html = parseBounded(spaced, (text) => marked.parse(text, { async: false, breaks: true }));
	html = html
		.replace(/\*\*([^*<>\n]+)\*\*/g, '<strong>$1</strong>')
		.replace(/\*([^*<>\n]+)\*/g, '<em>$1</em>')
		// A table is one of the few blocks allowed to be wider than the column it sits in, and it gets
		// its OWN scroller rather than pushing the page sideways (`AGENTS.md` ▸ Hit every surface).
		// Wrapped here rather than styled `display: block`, which would also stop it filling its column
		// on a wide screen: this leaves every existing rendering untouched and only adds the scroll.
		// A hard break carries two different meanings in this content: the source separates paragraphs
		// with a SINGLE newline ("Prerequisites." on its own line, a `•` bullet per line), and it also
		// wraps a long sentence. Only the first deserves air, so only a break that follows the end of a
		// sentence gets it — a break mid-sentence is a wrapping artifact and stays tight. The air is an
		// ELEMENT because a <br> takes no margin in any browser: display, line-height and ::before all
		// measure zero.
		.replace(/([.!?:”’"')\]])(<br\s*\/?>)/g, '$1$2<span class="prose-break"></span>')
		.replace(/<table>/g, '<div class="prose-table-scroll"><table>')
		.replace(/<\/table>/g, '</table></div>');
	return sanitize(html);
}

/**
 * The same pipeline for a fragment that must stay INLINE — a spell's "at higher levels" line, its
 * material component. Both carry Markdown in the SRD (`create_undead` has `**Ghouls**`), and both
 * used to be interpolated as plain text, so the syntax showed literally. `parseInline` skips the
 * block grammar, so no stray `<p>` lands inside a one-line callout.
 */
export function renderContentMarkdownInline(md: string): string {
	const html = parseBounded(md, (text) => marked.parseInline(text, { async: false }));
	return sanitize(
		html
			.replace(/\*\*([^*<>\n]+)\*\*/g, '<strong>$1</strong>')
			.replace(/\*([^*<>\n]+)\*/g, '<em>$1</em>'),
	);
}

/** Sanitize a raw HTML string (no Markdown pass) — DOMPurify keeps safe inline tags like <b>/<em> and
 *  strips anything executable (<script>, on* handlers, javascript:). The shared seam for `{@html …}`
 *  of any string that could be user-authored — incl. i18n catalog strings, which are NOT trusted:
 *  a catalog may be a file a user dropped in (`i18n/dropped-catalog.ts`). */
export function sanitizeHtml(html: string): string {
	return sanitize(html);
}
