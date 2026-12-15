/**
 * §4, §5.2 and §8.3: a type written each way the spec gives it one meaning is that type. Each set is
 * one body over a parameter typed each way (../spellings.ts): `T?`, `T | None` and `Optional<T>`
 * (§4.1); a function type and its `Fn` (§6.4); an alias and its expansion (§4.6); and each type form
 * beside the plain type it reduces to, a meet, a difference, `S["x"]`, `keyof`, a mapped type, a
 * type `match`, `any` and a recursive alias, met by every operation a value meets: field reads and
 * writes, `==`, patterns, field loops, codecs and overload choice. Each form had to be taught,
 * consumer by consumer, to each of them (research/bug-history.md, P2 and P6). A union of structs
 * read per member, and narrowed by each test, is the match it abbreviates (§4.2).
 *
 * A meet here is of types, never of a declared struct and braces: braces where a type stands are an
 * anonymous struct type, which no declared struct is within (§8.5), so that meet is `Never`.
 */

import type { CheckedEquivalence, RunEquivalence } from '../equivalences.ts';
import { type Spelling, spelledSet } from '../spellings.ts';

/** Each spelling's type for the parameter, read as `subject`. */
function typed(spellings: Readonly<Record<string, string>>): Readonly<Record<string, Spelling>> {
  return Object.fromEntries(
    Object.entries(spellings).map(([name, type]) => [name, { types: { subject: type } }]),
  );
}

const spot = [
  "import * as json from '/std/json'",
  'struct Spot { x: Int, y: Int }',
  'fn place(s: Spot) -> String: "spot"',
  'fn place(s: Int) -> String: "int"',
];

/** Every operation a struct value meets, read back as one string. */
const structBody = [
  'let copy = v',
  'copy.x += 10',
  'const fields = [for k, f in ...v: `${k}${f}`].join("")',
  'const matched = match v:',
  '  case Spot{x, y}: `${x}/${y}`',
  '`${v.x},${v["y"]},${copy.x},${v == Spot{x: 1, y: 2}},${fields},${matched},${json.stringify(v)},${place(v)}`',
];

const structOutcome = '"1,2,11,true,x1y2,1/2,{\\"x\\":1,\\"y\\":2},spot"';

export const runSets: readonly RunEquivalence[] = [
  spelledSet({
    type: 'String',
    name: 'formMeet',
    outcome: structOutcome,
    declarations: spot,
    spellings: typed({
      plain: 'Spot',
      meet: 'Spot & (Spot | Int)',
      meetReversed: '(Int | Spot) & Spot',
    }),
    head: ({ subject }) => `(v: ${subject}) -> String`,
    body: () => structBody,
    use: (f) => `${f}(Spot{x: 1, y: 2})`,
  }),
  spelledSet({
    type: 'String',
    name: 'formAliasedMeet',
    outcome: structOutcome,
    declarations: [...spot, 'type Spotted = Spot & (Spot | None)'],
    spellings: typed({ plain: 'Spot', alias: 'Spotted' }),
    head: ({ subject }) => `(v: ${subject}) -> String`,
    body: () => structBody,
    use: (f) => `${f}(Spot{x: 1, y: 2})`,
  }),
  spelledSet({
    type: 'String',
    name: 'formDifference',
    outcome: '"7,true,int,i7"',
    declarations: [
      'struct Dot { x: Int }',
      'fn place(s: Dot) -> String: "dot"',
      'fn place(s: Int) -> String: "int"',
    ],
    spellings: typed({
      plain: 'Int',
      ofOptional: 'Int? - None',
      ofUnion: '(Int | String) - String',
    }),
    head: ({ subject }) => `(v: ${subject}) -> String`,
    body: () => [
      'const tested = v is Int',
      'const matched = match v:',
      '  case 7: "i7"',
      '  case _: "other"',
      '`${v},${tested},${place(v)},${matched}`',
    ],
    use: (f) => `${f}(7)`,
  }),
  spelledSet({
    type: 'String',
    name: 'formFieldOf',
    outcome: '"3,true,4"',
    declarations: ['struct Spot { x: Int, y: Int }'],
    spellings: typed({ plain: 'Int', keyed: 'Spot["x"]' }),
    head: ({ subject }) => `(v: ${subject}) -> String`,
    body: () => ['const n = v + 1', '`${v},${v == 3},${n}`'],
    use: (f) => `${f}(3)`,
  }),
  spelledSet({
    type: 'String',
    name: 'formKeys',
    outcome: '"y,true,yes"',
    declarations: ['struct Spot { x: Int, y: Int }'],
    spellings: typed({ plain: '"x" | "y"', keys: 'keyof(Spot)' }),
    head: ({ subject }) => `(v: ${subject}) -> String`,
    body: () => [
      'const matched = match v:',
      '  case "y": "yes"',
      '  case "x": "no"',
      '`${v},${v == "y"},${matched}`',
    ],
    use: (f) => `${f}("y")`,
  }),
  spelledSet({
    type: 'String',
    name: 'formMapped',
    outcome: '"1,2,11,true,x1y2,{\\"x\\":1,\\"y\\":2}"',
    declarations: ["import * as json from '/std/json'", 'struct Spot { x: Int, y: Int }'],
    spellings: typed({
      plain: 'struct { x: Int, y: Int }',
      mapped: '{ [F in keyof(Spot)]: Spot[F] }',
    }),
    head: ({ subject }) => `(v: ${subject}) -> String`,
    body: () => [
      'let copy = v',
      'copy.x += 10',
      'const fields = [for k, f in ...v: `${k}${f}`].join("")',
      '`${v.x},${v["y"]},${copy.x},${v == struct{x: 1, y: 2}},${fields},${json.stringify(v)}`',
    ],
    use: (f) => `${f}(struct{x: 1, y: 2})`,
  }),
  spelledSet({
    type: 'String',
    name: 'formMatch',
    outcome: '"ab,1,true"',
    declarations: ['type Named<T> = match T:', '  case Int: String', '  case _: Bool'],
    spellings: typed({ plain: 'String', matched: 'Named<Int>' }),
    head: ({ subject }) => `(v: ${subject}) -> String`,
    body: () => ['`${v + "b"},${v.length()},${v == "a"}`'],
    use: (f) => `${f}("a")`,
  }),
  spelledSet({
    type: 'String',
    name: 'formAny',
    outcome: '"true;n5"',
    declarations: [
      'trait Shown { fn shown(self: Self) -> String }',
      'fn shown(self: Int) -> String: `n${self}`',
    ],
    spellings: typed({ plain: 'Int', boxed: 'any(Shown)', boxedTwice: 'any(Shown & Stringable)' }),
    head: ({ subject }) => `(v: ${subject}) -> String`,
    body: () => ['`${v == 5};${v.shown()}`'],
    use: (f) => `${f}(5)`,
  }),
  spelledSet({
    type: 'String',
    name: 'formRecursive',
    outcome: '"3,true,list"',
    declarations: [
      'type Nested = Int | Array<Nested>',
      'type Looped = Int | Array<Looped>',
      'fn sizeOf(n: Nested) -> Int:',
      '  match n:',
      '    case Int: 1',
      '    case Array<Nested>: n.reduce(0, fn(acc, inner): acc + sizeOf(inner))',
    ],
    spellings: typed({ plain: 'Nested', renamed: 'Looped', unrolled: 'Int | Array<Nested>' }),
    head: ({ subject }) => `(v: ${subject}) -> String`,
    body: () => [
      'const kind = if v is Int: "int" else: "list"',
      '`${sizeOf(v)},${v == [1, [2, 3]]},${kind}`',
    ],
    use: (f) => `${f}([1, [2, 3]])`,
  }),
  spelledSet({
    // `T?` is sugar for `T | None`, which the prelude names `Optional<T>` (§4.1).
    name: 'optionalSpellings',
    type: 'Int',
    outcome: '8',
    declarations: ['fn absent() -> Int?: none'],
    spellings: typed({ sugar: 'Int?', union: 'Int | None', named: 'Optional<Int>' }),
    head: ({ subject }) => `(x: ${subject}) -> Int`,
    body: () => ['x ?? 1'],
    use: (f) => `${f}(7) + ${f}(absent())`,
  }),
  spelledSet({
    // Every function type is `Fn<Args, Result, Kind, Send>`, each head its sugar (§6.4).
    name: 'functionTypeSpellings',
    type: 'Int',
    outcome: '11',
    spellings: typed({
      sugar: 'fn(Int, Int) -> Int',
      fn: 'Fn<(Int, Int), Int>',
      sendable: 'sendable fn(Int, Int) -> Int',
      sendableFn: 'Fn<(Int, Int), Int, Never, Never>',
    }),
    head: ({ subject }) => `(f: ${subject}) -> Int`,
    body: () => ['f(5, 6)'],
    use: (f) => `${f}(fn(a, b): a + b)`,
  }),
  spelledSet({
    // An alias is the type it names (§4.6).
    name: 'aliasExpansion',
    type: 'Int',
    outcome: '4',
    declarations: ['type Pairing = (Int, String)'],
    spellings: typed({ alias: 'Pairing', expansion: '(Int, String)' }),
    head: ({ subject }) => `(p: ${subject}) -> Int`,
    body: () => ['const n, s = p', 'n + s.length()'],
    use: (f) => `${f}((1, "abc"))`,
  }),
  spelledSet({
    // A struct through `- None`: read, written, keyed and compared as the struct.
    name: 'formDifferenceStruct',
    type: 'String',
    outcome: '"1,11,2,true"',
    declarations: ['struct Probe { x: Int, y: Int }'],
    spellings: typed({ plain: 'Probe', difference: 'Probe? - None' }),
    head: ({ subject }) => `(v: ${subject}) -> String`,
    body: () => [
      'let copy = v',
      'copy.x += 10',
      '`${v.x},${copy.x},${v["y"]},${v == Probe{x: 1, y: 2}}`',
    ],
    use: (f) => `${f}(Probe{x: 1, y: 2})`,
  }),
  spelledSet({
    // A codec at a difference: `json.parse<A - None>` reads what `json.parse<A>` does.
    name: 'formDifferenceCodec',
    type: 'String',
    outcome: '"7"',
    declarations: ["import * as json from '/std/json'", 'struct Coded { n: Int }'],
    spellings: typed({ plain: 'Coded', difference: 'Coded? - None' }),
    head: () => '(text: String) -> String',
    body: ({ subject }) => [
      `match json.parse<${subject}>(text):`,
      '  case Ok(c): `${c.n}`',
      '  case Err(_): "err"',
    ],
    use: (f) => `${f}("{\\"n\\":7}")`,
  }),
  {
    // A field every member of a union of structs names reads per member, as a match would.
    name: 'unionSharedField',
    type: 'Int',
    outcome: '7',
    declarations: [
      'struct Circle { kind: "circle", size: Int }',
      'struct Square { kind: "square", size: Int, side: Int }',
      'fn circle() -> Circle | Square: Circle{kind: "circle", size: 3}',
      'fn square() -> Circle | Square: Square{kind: "square", size: 4, side: 9}',
      'fn sizeMatched(s: Circle | Square) -> Int:',
      '  match s:',
      '    case Circle: s.size',
      '    case Square: s.size',
    ],
    members: {
      read: 'circle().size + square().size',
      matched: 'sizeMatched(circle()) + sizeMatched(square())',
    },
  },
  {
    // A literal test on a shared field narrows to the members admitting it, as a type test and
    // a pattern do (§4.2).
    name: 'unionLiteralNarrowing',
    type: 'Int',
    outcome: '9',
    declarations: [
      'struct Circle { kind: "circle", size: Int }',
      'struct Square { kind: "square", size: Int, side: Int }',
      'fn circle() -> Circle | Square: Circle{kind: "circle", size: 3}',
      'fn square() -> Circle | Square: Square{kind: "square", size: 4, side: 9}',
      'fn sideByField(s: Circle | Square) -> Int: if s.kind == "square": s.side else: 0',
      'fn sideByType(s: Circle | Square) -> Int: if s is Square: s.side else: 0',
      'fn sideByPattern(s: Circle | Square) -> Int:',
      '  match s:',
      '    case Square{side}: side',
      '    case _: 0',
    ],
    members: {
      field: 'sideByField(square()) + sideByField(circle())',
      type: 'sideByType(square()) + sideByType(circle())',
      pattern: 'sideByPattern(square()) + sideByPattern(circle())',
    },
  },
];

export const checkedSets: readonly CheckedEquivalence[] = [
  {
    // `T?`, `T | None` and `Optional<T>` refuse the same argument.
    name: 'optionalSpellingsRefuse',
    codes: [5001],
    members: {
      sugar: ['fn takes(x: Int?) -> Int: x ?? 0', 'fn subject() -> Int: takes("s")'],
      union: ['fn takes(x: Int | None) -> Int: x ?? 0', 'fn subject() -> Int: takes("s")'],
      named: ['fn takes(x: Optional<Int>) -> Int: x ?? 0', 'fn subject() -> Int: takes("s")'],
    },
  },
  {
    // `fn(A) -> R` and `Fn<(A,), R>` refuse the same function.
    name: 'functionSpellingsRefuse',
    codes: [5001],
    members: {
      sugar: [
        'fn applied(f: fn(Int) -> Int) -> Int: f(1)',
        'fn subject() -> Int: applied(fn(s: String): 1)',
      ],
      fn: [
        'fn applied(f: Fn<(Int,), Int>) -> Int: f(1)',
        'fn subject() -> Int: applied(fn(s: String): 1)',
      ],
    },
  },
];
