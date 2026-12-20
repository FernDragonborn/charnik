/** Where the app's narrow layout starts (`docs/internals/ui.md` ▸ A narrow window): one width, so
 *  the layout's own rules and the parts that change place agree on it. The stylesheets name it
 *  `--narrow-window` (`styles/media.css`, held equal to this by a test). */
export const NARROW_WINDOW_QUERY = '(max-width: 800px)';

/** A finger's screen rather than a mouse's — what tells a phone from a desktop window dragged small
 *  (`internals/ui.md` ▸ A narrow window): the pointer, not the width. The DEVICE: what is pressing
 *  right now is `inputModality`'s. The stylesheets name it `--finger` (`styles/media.css`). */
export const FINGER_QUERY = '(pointer: coarse)';

/** Below this a mouse-driven play screen deals its panels into columns of tabs
 *  (`internals/ui.md` ▸ A narrow window); the mock is drawn at 512 and 768. */
export const COLUMNS_WINDOW_QUERY = '(max-width: 1023px)';

/** Wide enough for three columns of tabs rather than two. */
export const THREE_COLUMNS_QUERY = '(min-width: 760px)';
