/**
 * A field a struct constraint names, `S["k"]`, has one data kind, the one its entry allows (§9.2,
 * proposal 21's B134): the data rule judging code holding `s.k` and a `DataKind` bound asked of it
 * give the same answer, and an entry whose struct holds kinded data at any depth is of that kind
 * (§9.1), as the concrete type behind it is. `DataKind<K>` is an upper bound (proposal 23, Rule 8),
 * so an entry is live or simple however it is written. An entry no trait gives a kind is of the
 * kinds its own struct constraints imply, `DataKind<Never>` where there are none, as an associated
 * type's bounds are (§9.2), every field held to them, those the open constraint doesn't name too.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { codesOf, socket } from './kinds.test-kit.ts';

const codes = checkerDiagnostics;

/** The kinds a value of `S["k"]` may be of. */
type Kinds = 'live or simple' | 'simple';

/** Each entry `k` may have, and the kinds a value of `S["k"]` may be of under it. */
const entries: readonly (readonly [string, Kinds])[] = [
  ['DataKind<Live>', 'live or simple'],
  ['DataKind<Never>', 'simple'],
  ['Sendable', 'simple'],
  ['Tag', 'simple'],
  ['DataKind<Live> & { j: DataKind<Live> }', 'live or simple'],
  ['DataKind<Live> & { j: Socket }', 'live or simple'],
  // A simple field beside a live one leaves the struct live, as a concrete struct holding both is.
  ['DataKind<Live> & { j: Socket, n: Int }', 'live or simple'],
  // A struct with no field but those the constraint names meets the entry with simple data.
  ['DataKind<Live> & { [_]: DataKind<Live> }', 'live or simple'],
  // An open struct constraint narrows no kind a written DataKind says: its unnamed fields may
  // hold any.
  ['DataKind<Live> & { n: Int }', 'live or simple'],
  // A struct constraint implies the kinds its fields' entries say, as a written DataKind would.
  ['{ j: DataKind<Live> }', 'live or simple'],
  ['{ j: Socket }', 'live or simple'],
  ['{ j: Socket, n: Int }', 'live or simple'],
  ['{ [_]: DataKind<Live> }', 'live or simple'],
  ['{ j: Tag }', 'simple'],
];

/** The declarations every source here holds: a live host type, and a trait saying no kind. */
const declarations = [socket, 'trait Tag {}'];

/** `S: { k: <entry> }`. */
const bounded = (entry: string) => `S: { k: ${entry} }`;

/** Whether unmarked code holding `s.k` is refused for holding live data. */
function heldAsLive(entry: string): boolean {
  const source = [
    ...declarations,
    `fn f<${bounded(entry)}>(s: S) -> Int:`,
    '  const x = s.k',
    '  0',
  ];
  return codesOf(...source).includes(codes.unmarkedHolds.code);
}

/** Whether `s.k` meets `DataKind<kinds>` in live code, which may hold either kind. */
function meets(entry: string, kinds: string): boolean {
  const source = [
    ...declarations,
    `fn needs<T: DataKind<${kinds}>>(t: T) -> Int: 1`,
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
        meetsSimple: meets(entry, 'Never'),
        meetsLive: meets(entry, 'Live'),
      }).toEqual({
        heldAsLive: kinds !== 'simple',
        meetsSimple: kinds === 'simple',
        meetsLive: true,
      });
    },
  );
});

describe('a struct constraint entry where nothing written implies a kind', () => {
  /** The codes a live caller gives `S` as a struct whose field `k` is `type`. */
  const callingWith = (entry: string, type: string) =>
    codesOf(
      ...declarations,
      'struct Inner { j: Socket }',
      `struct X { k: ${type} }`,
      `fn f<${bounded(entry)}>(s: S) -> Int:`,
      '  const x = s.k',
      '  0',
      'live fn main(x: X) -> Int: f(x)',
    );

  it('is simple, refusing a field holding live data', () => {
    expect(callingWith('Tag', 'Socket')).toEqual([codes.unmetCondition.code]);
    expect(callingWith('{ j: Tag }', 'Inner')).toEqual([codes.unmetCondition.code]);
  });

  it('takes the kind its own struct constraint implies, met by a field holding it', () => {
    expect(callingWith('{ j: Socket }', 'Inner')).toEqual([codes.unmarkedHolds.code]);
  });

  it('is met by a field of simple data, and widened by a written DataKind', () => {
    expect(callingWith('Tag', 'Int')).toEqual([]);
    expect(callingWith('DataKind<Live> & Tag', 'Socket')).toEqual([codes.unmarkedHolds.code]);
  });
});

describe('a struct constraint leaving fields unnamed', () => {
  /**
   * The codes a live caller gives unmarked `f`, holding `s.k` under `entry`, with `k` a struct whose
   * named field is simple and whose unnamed one is live (§8.1: a struct may have fields a
   * constraint doesn't name).
   */
  const callingWith = (entry: string) =>
    codesOf(
      ...declarations,
      'struct Y { n: Int, sock: Socket }',
      'struct X { k: Y }',
      `fn f<${bounded(entry)}>(s: S) -> Int:`,
      '  const x = s.k',
      '  0',
      'live fn main(x: X) -> Int: f(x)',
    );

  // The kinds the constraint implies bound every field, so `Y` fails it (5134): accepting it
  // would let unmarked `f` hold a live value (§9.1).
  it.each(['{ n: Int }', '{}', '{ n: Tag }'])(
    'holds them to the kinds it implies: %s refuses a struct holding live data in one',
    (entry) => {
      expect(callingWith(entry)).toEqual([codes.unmetCondition.code]);
    },
  );
});
