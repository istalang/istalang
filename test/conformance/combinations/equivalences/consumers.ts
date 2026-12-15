/**
 * A difference, a union of structs, an optional and an `any` met by each consumer a value of one
 * meets (§4.2, §10.4, §11.3): a field read, a write to a copy, a key read, `==`, a codec reading
 * it, a pattern and an optional chain, beside the value narrowed first by a test the body writes.
 * Each consumer had to be taught each form (research/bug-history.md, P2), so the narrowed spelling
 * is the oracle.
 */

import type { RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // A struct through `- None`: read, written, keyed and compared as the struct.
    name: 'differenceConsumers',
    type: 'String',
    outcome: '"1,11,2,true"',
    declarations: [
      'struct Probe { x: Int, y: Int }',
      'fn throughDifference(v: Probe? - None) -> String:',
      '  let copy = v',
      '  copy.x += 10',
      '  `${v.x},${copy.x},${v["y"]},${v == Probe{x: 1, y: 2}}`',
      'fn throughNarrowing(v: Probe?) -> String:',
      '  if v is None: return "-"',
      '  let copy = v',
      '  copy.x += 10',
      '  `${v.x},${copy.x},${v["y"]},${v == Probe{x: 1, y: 2}}`',
    ],
    members: {
      difference: 'throughDifference(Probe{x: 1, y: 2})',
      narrowed: 'throughNarrowing(Probe{x: 1, y: 2})',
    },
  },
  {
    // A codec at a difference: `json.parse<A - None>` reads what `json.parse<A>` does.
    name: 'differenceCodec',
    type: 'String',
    outcome: '"7"',
    declarations: [
      "import * as json from '/std/json'",
      'struct Coded { n: Int }',
      'fn parsedDifference(text: String) -> String:',
      '  match json.parse<Coded? - None>(text):',
      '    case Ok(c): `${c.n}`',
      '    case Err(_): "err"',
      'fn parsedPlain(text: String) -> String:',
      '  match json.parse<Coded>(text):',
      '    case Ok(c): `${c.n}`',
      '    case Err(_): "err"',
    ],
    members: {
      difference: 'parsedDifference("{\\"n\\":7}")',
      plain: 'parsedPlain("{\\"n\\":7}")',
    },
  },
  {
    // A field every member of a union of structs names reads per member, as a match would.
    name: 'unionSharedField',
    type: 'String',
    outcome: '"3,4"',
    declarations: [
      'struct Circle { kind: "circle", size: Int }',
      'struct Square { kind: "square", size: Int, side: Int }',
      'fn sizeRead(s: Circle | Square) -> Int: s.size',
      'fn sizeMatched(s: Circle | Square) -> Int:',
      '  match s:',
      '    case Circle: s.size',
      '    case Square: s.size',
    ],
    members: {
      read: '`${sizeRead(Circle{kind: "circle", size: 3})},${sizeRead(Square{kind: "square", size: 4, side: 1})}`',
      matched:
        '`${sizeMatched(Circle{kind: "circle", size: 3})},${sizeMatched(Square{kind: "square", size: 4, side: 1})}`',
    },
  },
  {
    // A literal test on a shared field narrows to the members admitting it (§4.2).
    name: 'unionLiteralNarrowing',
    type: 'Int',
    outcome: '9',
    declarations: [
      'struct Circle { kind: "circle", size: Int }',
      'struct Square { kind: "square", size: Int, side: Int }',
      'fn sideByField(s: Circle | Square) -> Int: if s.kind == "square": s.side else: 0',
      'fn sideByType(s: Circle | Square) -> Int: if s is Square: s.side else: 0',
      'fn sideByPattern(s: Circle | Square) -> Int:',
      '  match s:',
      '    case Square{side}: side',
      '    case _: 0',
    ],
    members: {
      field:
        'sideByField(Square{kind: "square", size: 1, side: 9}) + sideByField(Circle{kind: "circle", size: 1})',
      type: 'sideByType(Square{kind: "square", size: 1, side: 9}) + sideByType(Circle{kind: "circle", size: 1})',
      pattern:
        'sideByPattern(Square{kind: "square", size: 1, side: 9}) + sideByPattern(Circle{kind: "circle", size: 1})',
    },
  },
  {
    // `a?.b`, `a?.f()` and `a?.b.f()` read, call and chain on `a` when present, else give none.
    name: 'optionalChains',
    type: 'String',
    outcome: '"2,3,5|-1,-1,-1"',
    declarations: [
      'struct Keeper { n: Int, items: Array<Int> }',
      'fn keeperPlusOne(self: Keeper) -> Int: self.n + 1',
      'fn chained(h: Keeper?) -> String:',
      '  `${h?.n ?? -1},${h?.keeperPlusOne() ?? -1},${h?.items.at(0) ?? -1}`',
      'fn spelled(h: Keeper?) -> String:',
      '  if h is None: return "-1,-1,-1"',
      '  `${h.n},${h.keeperPlusOne()},${h.items.at(0) ?? -1}`',
      'fn absentKeeper() -> Keeper?: none',
    ],
    members: {
      chained: '`${chained(Keeper{n: 2, items: [5]})}|${chained(absentKeeper())}`',
      spelled: '`${spelled(Keeper{n: 2, items: [5]})}|${spelled(absentKeeper())}`',
    },
  },
  {
    // A union of `any`s compared and stringified as the members it boxes.
    name: 'anyConsumers',
    type: 'String',
    outcome: '"true,false,3|x"',
    declarations: [
      'fn boxedJoined(xs: Array<any(Stringable)>) -> String:',
      '  `${xs[0] == 3},${xs[1] == 3},${xs.map { String(it) }.join("|")}`',
      'fn plainJoined(a: Int, b: String) -> String: `${a == 3},${false},${String(a)}|${b}`',
    ],
    members: {
      boxed: 'boxedJoined([3, "x"])',
      plain: 'plainJoined(3, "x")',
    },
  },
];
