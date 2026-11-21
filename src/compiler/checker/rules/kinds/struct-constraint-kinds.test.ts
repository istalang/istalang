/**
 * A field a struct constraint names, `S["k"]`, has one data kind, the one its entry allows (§9.2,
 * proposal 21's B134): the data rule judging code holding `s.k` and a `DataKind` bound asked of it
 * give the same answer, and an entry whose struct holds kinded data at any depth is of that kind
 * (§9.1), as the concrete type behind it is. An entry some of whose values are simple is live or
 * simple, however it is written: `DataKind<"live">` is met only by a type all of whose values are
 * live (§8.4).
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { codesOf, socket } from './kinds.test-kit.ts';

const codes = checkerDiagnostics;

/** The kinds a value of `S["k"]` may be of. */
type Kinds = 'live' | 'live or simple' | 'simple';

/** Each entry `k` may have, and the kinds a value of `S["k"]` may be of under it. */
const entries: readonly (readonly [string, Kinds])[] = [
  ['DataKind<"live">', 'live'],
  ['DataKind<"live" | "simple">', 'live or simple'],
  ['DataKind<"simple">', 'simple'],
  ['Sendable', 'simple'],
  ['struct { j is DataKind<"live"> }', 'live'],
  ['struct { j: Socket }', 'live'],
  // A simple field beside a live one leaves the struct live, as a concrete struct holding both is.
  ['struct { j: Socket, n: Int }', 'live'],
  ['struct { j is DataKind<"live" | "simple"> }', 'live or simple'],
  // A struct with no field but those the constraint names meets the entry with simple data.
  ['struct { [_] is DataKind<"live"> }', 'live or simple'],
];

/** `S is struct { k is <entry> }`. */
const bounded = (entry: string) => `S is struct { k is ${entry} }`;

/** Whether unmarked code holding `s.k` is refused for holding live data. */
function heldAsLive(entry: string): boolean {
  const source = [socket, `fn f<${bounded(entry)}>(s: S) -> Int:`, '  const x = s.k', '  0'];
  return codesOf(...source).includes(codes.unmarkedHolds.code);
}

/** Whether `s.k` meets `DataKind<marks>` in live code, which may hold either kind. */
function meets(entry: string, marks: string): boolean {
  const source = [
    socket,
    `fn needs<T is DataKind<${marks}>>(t: T) -> Int: 1`,
    `live fn f<${bounded(entry)}>(s: S) -> Int: needs(s.k)`,
  ];
  return codesOf(...source).length === 0;
}

describe('a field a struct constraint names (B134)', () => {
  it.each(entries)(
    'under %s, is %s for the data rule and for trait bounds alike',
    (entry, kinds) => {
      expect({
        heldAsLive: heldAsLive(entry),
        meetsSimple: meets(entry, '"simple"'),
        meetsLive: meets(entry, '"live"'),
      }).toEqual({
        heldAsLive: kinds !== 'simple',
        meetsSimple: kinds === 'simple',
        meetsLive: kinds === 'live',
      });
    },
  );
});
