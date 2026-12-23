/** Where `name` is written as a key (`name:`) in `text`: the offsets of its first letter. */
function keyPlaces(text: string, name: string) {
  const escaped = name.replaceAll(/[$]/g, String.raw`\$`);
  const pattern = new RegExp(String.raw`(?<![\p{L}\p{N}_$])${escaped}(?=\s*:)`, "gu");
  return [...text.matchAll(pattern)].map((match) => match.index);
}

/**
 * Where the key that was at `offset` of `was` is in `now`, a text that renames made since changed:
 * offsets move, but the Nth `name:` of the text stays the Nth, since a rename of another name does
 * not add or remove this one. Undefined when `offset` is not a place of that key, or the key is no
 * longer there as many times: the caller does not guess.
 */
export function movedKey(was: string, now: string, name: string, offset: number) {
  const index = keyPlaces(was, name).indexOf(offset);
  return index < 0 ? undefined : keyPlaces(now, name)[index];
}
