/**
 * A shared entry's name (definition.md, "Names"): its members' names, the part they differ in, the
 * type arguments of the instances it runs, spelled `_`, so brackets the part opens it closes.
 * Spelled from the names alone, so it never depends on how lowering reached the members.
 */

/** Where a type argument's spelling starts, after any of these, and where it ends, at one. */
const opening = new Set(['<', ' ', '(', '[', ',']);
const closing = new Set(['>', ',', ')', ']']);

/** The name of the entry `names`' members share. */
export function sharedName(names: readonly string[]): string {
  const [first = '', ...others] = names;
  if (others.every((each) => each === first)) {
    return first;
  }
  const shortest = Math.min(...names.map(({ length }) => length));
  let prefix = commonLength(names, shortest, (name, at) => name[at]);
  while (prefix > 0 && !opening.has(first[prefix - 1] ?? '')) {
    prefix -= 1;
  }
  let suffix = commonLength(names, shortest - prefix, (name, at) => name.at(-1 - at));
  const open = depthOf(first.slice(0, prefix));
  while (
    suffix > 0 &&
    (!closing.has(first.at(-suffix) ?? '') || -depthOf(first.slice(first.length - suffix)) > open)
  ) {
    suffix -= 1;
  }
  return `${first.slice(0, prefix)}_${first.slice(first.length - suffix)}`;
}

/**
 * How many brackets `text` leaves open; below zero where it closes more than it opens. A function
 * type's arrow, `->`, closes nothing.
 */
function depthOf(text: string): number {
  let depth = 0;
  for (let at = 0; at < text.length; at += 1) {
    const character = text[at] ?? '';
    depth += character === '>' && text[at - 1] === '-' ? 0 : (brackets.get(character) ?? 0);
  }
  return depth;
}

const brackets = new Map([
  ['<', 1],
  ['(', 1],
  ['[', 1],
  ['>', -1],
  [')', -1],
  [']', -1],
]);

/** How many characters, up to `most`, every name has alike, each read by `at`. */
function commonLength(
  names: readonly string[],
  most: number,
  at: (name: string, position: number) => string | undefined,
): number {
  const [first = ''] = names;
  const alikeAt = (position: number) =>
    names.every((name) => at(name, position) === at(first, position));
  let length = 0;
  while (length < most && alikeAt(length)) {
    length += 1;
  }
  return length;
}
