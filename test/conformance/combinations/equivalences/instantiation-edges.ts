/**
 * Where a generic body judged once and its instance parted (research/bug-history.md, P9): an
 * instantiation merging a literal into its base, a test or a pattern the argument decides, items
 * rebuilt as a wider type, equality, codecs, defaults and writes through a shape. Each set calls
 * the generic function inferred and given, beside it written out at that argument (§8.1).
 */

import type { RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // `T | "a"` at `T = String`: the literal member merges into `String`, its case still taken.
    name: 'edgeMergedLiteral',
    type: 'String',
    outcome: '"lit,other"',
    declarations: [
      'fn kindOf<T>(x: T | "a") -> String:',
      '  match x:',
      '    case "a": "lit"',
      '    case _: "other"',
      'fn kindOfString(x: String) -> String:',
      '  match x:',
      '    case "a": "lit"',
      '    case _: "other"',
    ],
    members: {
      explicit: 'kindOf<String>("a") + "," + kindOf<String>("b")',
      substituted: 'kindOfString("a") + "," + kindOfString("b")',
    },
  },
  {
    // A type test the argument decides: `Int | T` at `T = Int` is `Int`, at `T = String` a union.
    name: 'edgeDecidedTest',
    type: 'String',
    outcome: '"true,false"',
    declarations: [
      'fn holdsInt<T>(x: Int | T) -> Bool: x is Int',
      'fn holdsIntAtInt(x: Int) -> Bool: x is Int',
      'fn holdsIntAtString(x: Int | String) -> Bool: x is Int',
    ],
    members: {
      explicit: '`${holdsInt<Int>(1)},${holdsInt<String>("s")}`',
      substituted: '`${holdsIntAtInt(1)},${holdsIntAtString("s")}`',
    },
  },
  {
    // An or-pattern over members the argument fills.
    name: 'edgeOrPattern',
    type: 'Int',
    outcome: '21',
    declarations: [
      'fn scored<T>(x: Int | String | T) -> Int:',
      '  match x:',
      '    case Int | String: 1',
      '    case _: 10',
      'fn scoredBool(x: Int | String | Bool) -> Int:',
      '  match x:',
      '    case Int | String: 1',
      '    case _: 10',
    ],
    members: {
      explicit: 'scored<Bool>(1) + scored<Bool>(true) + scored<Bool>(false)',
      substituted: 'scoredBool(1) + scoredBool(true) + scoredBool(false)',
    },
  },
  {
    // Loop items typed by the argument, each read through its own operations.
    name: 'edgeLoopItems',
    type: 'Int',
    outcome: '9',
    declarations: [
      'fn longest<T: Stringable>(xs: Array<T>) -> Int:',
      '  let best = 0',
      '  for x in xs:',
      '    const n = String(x).length()',
      '    if n > best: best = n',
      '  best',
      'fn longestInt(xs: Array<Int>) -> Int:',
      '  let best = 0',
      '  for x in xs:',
      '    const n = String(x).length()',
      '    if n > best: best = n',
      '  best',
    ],
    members: {
      inferred: 'longest([12, 123456789, 5])',
      explicit: 'longest<Int>([12, 123456789, 5])',
      substituted: 'longestInt([12, 123456789, 5])',
    },
  },
  {
    // Items rebuilt as a wider type: `Array<T>` given where `Array<T?>` stands (§8.1).
    name: 'edgeWidenedItems',
    type: 'Int',
    outcome: '2',
    declarations: [
      'fn presentItems<T>(xs: Array<T?>) -> Int: xs.filter { it is not None }.length()',
      'fn widened<T>(xs: Array<T>) -> Int: presentItems<T>(xs)',
      'fn widenedInt(xs: Array<Int>) -> Int: presentItems<Int>(xs)',
    ],
    members: {
      inferred: 'widened([1, 2])',
      explicit: 'widened<Int>([1, 2])',
      substituted: 'widenedInt([1, 2])',
    },
  },
  {
    // `==` in a generic body at a struct, an optional and a union argument.
    name: 'edgeEquality',
    type: 'String',
    outcome: '"true,false,true,false"',
    declarations: [
      'struct Spot { x: Int, y: Int }',
      'fn same<T>(a: T, b: T) -> Bool: a == b',
      'fn sameSpot(a: Spot, b: Spot) -> Bool: a == b',
      'fn sameOptional(a: Int?, b: Int?) -> Bool: a == b',
      'fn absent() -> Int?: none',
    ],
    members: {
      generic:
        '`${same(Spot{x: 1, y: 2}, Spot{x: 1, y: 2})},${same(Spot{x: 1, y: 2}, Spot{x: 2, y: 1})},${same<Int?>(absent(), absent())},${same<Int?>(absent(), 3)}`',
      substituted:
        '`${sameSpot(Spot{x: 1, y: 2}, Spot{x: 1, y: 2})},${sameSpot(Spot{x: 1, y: 2}, Spot{x: 2, y: 1})},${sameOptional(absent(), absent())},${sameOptional(absent(), 3)}`',
    },
  },
  {
    // A codec through a generic body: `json.stringify` at the argument writes what the instance
    // does.
    name: 'edgeCodec',
    type: 'String',
    outcome: '"[{\\"x\\":1,\\"y\\":null}]"',
    declarations: [
      "import * as json from '/std/json'",
      'struct Mark { x: Int, y: Int? }',
      'fn encodedAll<T: json.Encodable>(xs: Array<T>) -> String: json.stringify(xs)',
      'fn encodedMarks(xs: Array<Mark>) -> String: json.stringify(xs)',
    ],
    members: {
      inferred: 'encodedAll([Mark{x: 1, y: none}])',
      explicit: 'encodedAll<Mark>([Mark{x: 1, y: none}])',
      substituted: 'encodedMarks([Mark{x: 1, y: none}])',
    },
  },
  {
    // A generic struct's field default, filled where its literal leaves it out.
    name: 'edgeFieldDefault',
    type: 'Int',
    outcome: '8',
    declarations: [
      'struct Tray<T> { item: T, count: Int = 3 }',
      'fn trayTotal<T>(t: Tray<T>, extra: Int) -> Int: t.count + extra',
      'fn trayTotalInt(t: Tray<Int>, extra: Int) -> Int: t.count + extra',
    ],
    members: {
      inferred: 'trayTotal(Tray{item: 1}, 5)',
      explicit: 'trayTotal<Int>(Tray<Int>{item: 1}, 5)',
      substituted: 'trayTotalInt(Tray{item: 1}, 5)',
    },
  },
  {
    // A write through a shape: the subject's field changed on a copy, the rest kept.
    name: 'edgeShapeWrite',
    type: 'String',
    outcome: '"5:b"',
    declarations: [
      'struct Entry { n: Int, label: String }',
      'fn bumped<S: { n: exactly Int }>(s: S) -> S:',
      '  let t = s',
      '  t.n += 1',
      '  t',
      'fn bumpedEntry(s: Entry) -> Entry:',
      '  let t = s',
      '  t.n += 1',
      '  t',
    ],
    members: {
      inferred: '{ const e = bumped(Entry{n: 4, label: "b"}); `${e.n}:${e.label}` }',
      explicit: '{ const e = bumped<Entry>(Entry{n: 4, label: "b"}); `${e.n}:${e.label}` }',
      substituted: '{ const e = bumpedEntry(Entry{n: 4, label: "b"}); `${e.n}:${e.label}` }',
    },
  },
  {
    // A requirement called through the parameter at a union whose members meet it each (§8.2).
    name: 'edgeUnionWitness',
    type: 'String',
    outcome: '"i1,sab"',
    declarations: [
      'trait Described { fn described(self: Self) -> String }',
      'fn described(self: Int) -> String: `i${self}`',
      'fn described(self: String) -> String: `s${self}`',
      'fn allDescribed<T: Described>(xs: Array<T>) -> String: xs.map { it.described() }.join(",")',
      'fn allDescribedUnion(xs: Array<Int | String>) -> String: xs.map { it.described() }.join(",")',
    ],
    members: {
      explicit: 'allDescribed<Int | String>([1, "ab"])',
      substituted: 'allDescribedUnion([1, "ab"])',
    },
  },
  {
    // A field loop in a generic body at a declared struct.
    name: 'edgeFieldLoop',
    type: 'String',
    outcome: '"x=1;y=2"',
    declarations: [
      'struct Spot { x: Int, y: Int }',
      'fn listedFields<S: { [_]: Stringable }>(s: S) -> String: [for k, v in ...s: `${k}=${v}`].join(";")',
      'fn listedSpot(s: Spot) -> String: [for k, v in ...s: `${k}=${v}`].join(";")',
    ],
    members: {
      inferred: 'listedFields(Spot{x: 1, y: 2})',
      explicit: 'listedFields<Spot>(Spot{x: 1, y: 2})',
      substituted: 'listedSpot(Spot{x: 1, y: 2})',
    },
  },
];
