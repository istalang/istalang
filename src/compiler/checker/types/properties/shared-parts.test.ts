/**
 * Every property of what a value holds is answered once per part, however many paths of a value
 * reach it (value-walk.ts): a value whose parts share their parts, `depth` levels of two fields of
 * the next type, is checked in time and space growing with its types, not with its 2^depth paths.
 * Walked once per path, or answered by a list of every path's parts, each case here would take
 * hours or overflow an array.
 */

import { describe, expect, it } from 'vitest';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

/** How many levels each type holds two of the next. */
const depth = 30;

/** `depth` declarations of `kind`, each with two fields of the next, the last holding `leaf`. */
function sharing(kind: string, name: string, leaf = 'Int'): readonly string[] {
  return [
    ...Array.from(
      { length: depth },
      (_, level) => `${kind} ${name}${level} { a: ${name}${level + 1}, b: ${name}${level + 1} }`,
    ),
    `${kind} ${name}${depth} { x: ${leaf} }`,
  ];
}

describe('a value sharing its parts on every level', () => {
  it('is finite, sendable, a codec both ways and of no kind, found once per part', () => {
    const source = [
      "import Decodable, Encodable from '/std/json'",
      ...sharing('struct', 'S'),
      'fn keep<T is Sendable & Encodable & Decodable & DataKind<"simple">>(t: T) -> Int: 0',
      'fn main(s: S0) -> Int: keep(s)',
    ];
    expect(reported(source.join('\n')).codes).toEqual([]);
  });

  it('is live when its innermost part is, and only there', () => {
    const source = [
      'extern live struct Socket',
      ...sharing('struct', 'S', 'Socket'),
      'fn simple(s: S0) -> Int: 0',
      'live fn live(s: S0) -> Int: 0',
    ];
    expect(reported(source.join('\n')).codes).toEqual([checkerDiagnostics.unmarkedHolds.code]);
  });

  it('reaches each handle through its cells once, for the lifetime rule', () => {
    const source = [
      ...sharing('shared struct', 'H'),
      'live fn dispose(self: H0): ()',
      'live fn hold(h: H0, k: H0) -> Int:',
      '  const both = (h, k)',
      '  0',
    ];
    expect(reported(source.join('\n')).codes).toEqual([]);
  });
});
