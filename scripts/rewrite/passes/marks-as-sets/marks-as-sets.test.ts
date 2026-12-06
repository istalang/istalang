/**
 * The marks-as-sets pass on hand-picked sources.
 */

import { describe, expect, it } from 'vitest';
import { applyEdits } from '../../../../src/foundation/text/edits.ts';
import { readIsta } from '../../pass.ts';
import { marksAsSets } from './index.ts';

function rewritten(text: string): string {
  return applyEdits(
    text,
    marksAsSets(readIsta('main.ista', text)).flatMap(({ edits }) => edits),
  );
}

describe('marks-as-sets', () => {
  it.each([
    ['fn f(x: Future<Int, "ista">): x', 'fn f(x: Future<Int, Ista>): x'],
    ['fn f(g: Fn<(), Int, "simple">): g', 'fn f(g: Fn<(), Int, Never>): g'],
    ['M fn f<M in Mark>(g: Fn<(), Int, M>): g()', 'M fn f<M: Persistence>(g: Fn<(), Int, M>): g()'],
    ['fn f<M in Mark = "simple">(): 1', 'fn f<M: Persistence = Never>(): 1'],
    ['fn f<M in "simple" | "live">(): 1', 'fn f<M: Live>(): 1'],
    ['K fn f<K in Persistence>(): 1', 'K fn f<K in Persistence>(): 1'],
    ['fn f<T: DataKind<"live" | "simple">>(x: T): x', 'fn f<T: DataKind<Live>>(x: T): x'],
    ['fn f<T: DataKind<"simple">>(x: T): x', 'fn f<T: DataKind<Never>>(x: T): x'],
    ['trait T { type Key within Mark }', 'trait T { type Key within Persistence }'],
    ['fn f(x: Box<"live">): x', 'fn f(x: Box<Live>): x'],
    ['const s = "ista"', 'const s = "ista"'],
    ['fn f(g: Fn<(), Int, Never, "sendable">): g', 'fn f(g: Fn<(), Int, Never, Never>): g'],
    [
      'fn f<S in Sendability>(g: Fn<(), Int, Never, S>): g',
      'fn f<S: Captures>(g: Fn<(), Int, Never, S>): g',
    ],
    ['fn f<S in Sendability = "plain">(): 1', 'fn f<S: Captures = Captures>(): 1'],
    ['fn f<S in "sendable" | "inert">(): 1', 'fn f<S: Confined>(): 1'],
  ])('%j → %j', (source, expected) => {
    expect(rewritten(source)).toBe(expected);
    expect(rewritten(expected)).toBe(expected);
  });
});
