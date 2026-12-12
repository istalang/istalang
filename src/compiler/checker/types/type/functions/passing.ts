/**
 * How a parameter takes its argument (§6.1, §6.4, §7.3): by reference, the caller's place, which
 * the callee changes; or by value, with the words it writes, `mut` (the callee may change its own
 * holder of the value) and `esc` (it may keep the value after the call).
 *
 * - The by-value passings are ordered by what they allow, a 2×2 product: plain ≤ `esc` ≤ `mut esc`
 *   and plain ≤ `mut` ≤ `mut esc`. A function doing less with its argument fits where one doing
 *   more is expected (`passesWithin`), so a meet of two function types takes what both words allow,
 *   and `fn(esc T)` is below `fn(T)` nowhere.
 * - By reference and by value are unrelated: no function serves both ways.
 * - `passing` is the one constructor of a by-value passing, interning the four, so two equal
 *   passings are one object and compare with `===`.
 * - Words aren't a function's identity for overloading (§6.3) or its extern key: those read
 *   `passingKind`.
 */

import {
  parameterWordsText,
  type WordsWritten,
} from '../../../../syntax/tokens/words/parameter-words.ts';

export interface ByReference {
  readonly kind: 'reference';
}

export interface ByValue extends WordsWritten {
  readonly kind: 'value';
}

export type Passing = ByReference | ByValue;

export const byReference: ByReference = { kind: 'reference' };

const interned: readonly ByValue[] = [false, true].flatMap((mut) =>
  [false, true].map((esc): ByValue => ({ kind: 'value', mut, esc })),
);

/** The by-value passing writing `words`, plain where none. */
export function byValueWith(words: WordsWritten | undefined): ByValue {
  const index = (words?.mut === true ? 2 : 0) + (words?.esc === true ? 1 : 0);
  return interned[index] as ByValue;
}

/** By value, writing no word: the callee neither changes nor keeps its argument. */
export const plainValue: ByValue = byValueWith(undefined);

/** Whether a parameter passing `given` serves where one passing `expected` is (the banner). */
export function passesWithin(given: Passing, expected: Passing): boolean {
  if (given.kind === 'reference' || expected.kind === 'reference') {
    return given.kind === expected.kind;
  }
  return (!given.mut || expected.mut) && (!given.esc || expected.esc);
}

/**
 * Whether each by-value parameter of `lower` writes no word the by-value one of `upper` at its
 * position doesn't, so a function taking `lower` serves where one taking `upper` is called: the one
 * order of words every relation reads. A position either lacks, or one passed by reference against
 * one by value, is the pairing's to judge, never the words'.
 */
export function wordsWithin(
  lower: readonly { readonly passing: Passing }[],
  upper: readonly { readonly passing: Passing }[],
): boolean {
  return lower.every(({ passing }, index) => {
    const other = upper[index]?.passing;
    return passing.kind !== 'value' || other?.kind !== 'value' || passesWithin(passing, other);
  });
}

/** What `passings` all allow, by value: each word only where every one writes it. */
export function sharedWords(passings: readonly ByValue[]): ByValue {
  return byValueWith({
    mut: passings.every((each) => each.mut),
    esc: passings.every((each) => each.esc),
  });
}

/** `passing` as a function type's item prints it before the item's type: `&`, `mut `, or none. */
export function passingText(passing: Passing): string {
  return passing.kind === 'reference' ? '&' : parameterWordsText(passing);
}
