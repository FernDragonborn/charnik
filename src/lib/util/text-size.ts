/*
 * Text size: how large the type is drawn, as the player's setting (Settings ▸ General). The installed
 * app has no browser zoom to reach for, so the setting is the way a player who finds the text small
 * makes it larger. The font-size tokens are multiplied by `--text-scale`, which the root element's
 * `data-text-size` sets (`styles/tokens.css`), and a layout keeps its widths. Under a mouse only the
 * type grows; under a finger the larger steps draw the controls at a finger's full size as well. The
 * system's own text size reaches a phone's page too, and the two multiply: each is the player's own ask.
 */

/** An open enum, not a number field: another step is a new case, never a typed value. */
export const TEXT_SIZE = { standard: 'standard', large: 'large', larger: 'larger' } as const;
export type TextSize = (typeof TEXT_SIZE)[keyof typeof TEXT_SIZE];
export const TEXT_SIZE_CHOICES: readonly TextSize[] = Object.values(TEXT_SIZE);

/** What the root element says: a save holding a step this build does not know reads as standard. */
export const textSizeOnScreen = (setting: string): TextSize =>
	TEXT_SIZE_CHOICES.includes(setting as TextSize) ? (setting as TextSize) : TEXT_SIZE.standard;
