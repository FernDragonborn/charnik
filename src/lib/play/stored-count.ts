/** A count as the save may hold it: a whole number from 0 to the largest the save's schema accepts.
 *  A roll of twenty-one digits, or a coin count of `1e400`, is held to that bound where it is
 *  written — stored as it comes, it would make every later save of the character refuse. */
export const storedCount = (n: number): number =>
	Number.isNaN(n) ? 0 : Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.round(n)));
