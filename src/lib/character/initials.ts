/** What stands in a portrait's place: the first letters of the name's capitalised words, at most
 *  two ("Karroth the Red" → "KR"), else the name's first letter. */
export function initialsOf(name: string): string {
	const words = name.trim().split(/\s+/u).filter(Boolean);
	const capitalised = words.filter((word) => /^\p{Lu}/u.test(word));
	const picked = capitalised.length ? capitalised : words;
	return picked
		.slice(0, 2)
		.map((word) => [...word][0] ?? '')
		.join('')
		.toLocaleUpperCase();
}
