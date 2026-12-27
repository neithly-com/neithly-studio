// The one file other extensions can import: what it exports is what you share, the rest stays yours.

/** The number of words of a text. */
export const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;
