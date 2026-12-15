/**
 * A value typed through a type form is the value typed by what the form names (§4.2, §4.6, §5.2,
 * §8.3, §8.6): a meet, a difference, an `any`, a field's type by key, keys, a mapped type, a type
 * `match` and a recursive alias, each beside the plain type it reduces to. A meet here is of types,
 * never of a declared struct and braces: braces where a type stands are an anonymous struct type,
 * which no declared struct is within (§8.5), so that meet is `Never`. Each form had to be taught,
 * consumer by consumer, to every operation a value meets (research/bug-history.md, P2 and P6), so
 * each set runs one body of those operations (field reads and writes, `==`, patterns, field loops,
 * codecs, overload choice, type tests) over a parameter typed each way.
 */

import type { RunEquivalence } from '../equivalences.ts';
import { capitalized } from '../generated.ts';

/** A set of one function per spelling of a parameter's type, `body` alike in each. */
interface SpelledSet {
  readonly name: string;
  readonly outcome: string;
  /** Declarations the bodies need. */
  readonly context: readonly string[];
  /** Each spelling's type, by the name its member takes. */
  readonly spellings: Readonly<Record<string, string>>;
  readonly body: readonly string[];
  /** The value every function is called with. */
  readonly argument: string;
}

/** `set` as an equivalence: one function per spelling, `body` alike in each, and a call of each. */
function spelledSet({
  name,
  outcome,
  context,
  spellings,
  body,
  argument,
}: SpelledSet): RunEquivalence {
  const functionOf = (spelling: string) => `${name}${capitalized(spelling)}`;
  return {
    name,
    type: 'String',
    outcome,
    declarations: [
      ...context,
      ...Object.entries(spellings).flatMap(([spelling, type]) => [
        `fn ${functionOf(spelling)}(v: ${type}) -> String:`,
        ...body.map((line) => `  ${line}`),
      ]),
    ],
    members: Object.fromEntries(
      Object.keys(spellings).map((spelling) => [spelling, `${functionOf(spelling)}(${argument})`]),
    ),
  };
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
    name: 'formMeet',
    outcome: structOutcome,
    context: spot,
    spellings: { plain: 'Spot', meet: 'Spot & (Spot | Int)', meetReversed: '(Int | Spot) & Spot' },
    body: structBody,
    argument: 'Spot{x: 1, y: 2}',
  }),
  spelledSet({
    name: 'formAliasedMeet',
    outcome: structOutcome,
    context: [...spot, 'type Spotted = Spot & (Spot | None)'],
    spellings: { plain: 'Spot', alias: 'Spotted' },
    body: structBody,
    argument: 'Spot{x: 1, y: 2}',
  }),
  spelledSet({
    name: 'formDifference',
    outcome: '"7,true,int,i7"',
    context: [
      'struct Dot { x: Int }',
      'fn place(s: Dot) -> String: "dot"',
      'fn place(s: Int) -> String: "int"',
    ],
    spellings: { plain: 'Int', ofOptional: 'Int? - None', ofUnion: '(Int | String) - String' },
    body: [
      'const tested = v is Int',
      'const matched = match v:',
      '  case 7: "i7"',
      '  case _: "other"',
      '`${v},${tested},${place(v)},${matched}`',
    ],
    argument: '7',
  }),
  spelledSet({
    name: 'formFieldOf',
    outcome: '"3,true,4"',
    context: ['struct Spot { x: Int, y: Int }'],
    spellings: { plain: 'Int', keyed: 'Spot["x"]' },
    body: ['const n = v + 1', '`${v},${v == 3},${n}`'],
    argument: '3',
  }),
  spelledSet({
    name: 'formKeys',
    outcome: '"y,true,yes"',
    context: ['struct Spot { x: Int, y: Int }'],
    spellings: { plain: '"x" | "y"', keys: 'keyof(Spot)' },
    body: [
      'const matched = match v:',
      '  case "y": "yes"',
      '  case "x": "no"',
      '`${v},${v == "y"},${matched}`',
    ],
    argument: '"y"',
  }),
  spelledSet({
    name: 'formMapped',
    outcome: '"1,2,11,true,x1y2,{\\"x\\":1,\\"y\\":2}"',
    context: ["import * as json from '/std/json'", 'struct Spot { x: Int, y: Int }'],
    spellings: { plain: 'struct { x: Int, y: Int }', mapped: '{ [F in keyof(Spot)]: Spot[F] }' },
    body: [
      'let copy = v',
      'copy.x += 10',
      'const fields = [for k, f in ...v: `${k}${f}`].join("")',
      '`${v.x},${v["y"]},${copy.x},${v == struct{x: 1, y: 2}},${fields},${json.stringify(v)}`',
    ],
    argument: 'struct{x: 1, y: 2}',
  }),
  spelledSet({
    name: 'formMatch',
    outcome: '"ab,1,true"',
    context: ['type Named<T> = match T:', '  case Int: String', '  case _: Bool'],
    spellings: { plain: 'String', matched: 'Named<Int>' },
    body: ['`${v + "b"},${v.length()},${v == "a"}`'],
    argument: '"a"',
  }),
  spelledSet({
    name: 'formAny',
    outcome: '"true;n5"',
    context: [
      'trait Shown { fn shown(self: Self) -> String }',
      'fn shown(self: Int) -> String: `n${self}`',
    ],
    spellings: { plain: 'Int', boxed: 'any(Shown)', boxedTwice: 'any(Shown & Stringable)' },
    body: ['`${v == 5};${v.shown()}`'],
    argument: '5',
  }),
  spelledSet({
    name: 'formRecursive',
    outcome: '"3,true,list"',
    context: [
      'type Nested = Int | Array<Nested>',
      'type Looped = Int | Array<Looped>',
      'fn sizeOf(n: Nested) -> Int:',
      '  match n:',
      '    case Int: 1',
      '    case Array<Nested>: n.reduce(0, fn(acc, inner): acc + sizeOf(inner))',
    ],
    spellings: { plain: 'Nested', renamed: 'Looped', unrolled: 'Int | Array<Nested>' },
    body: [
      'const kind = if v is Int: "int" else: "list"',
      '`${sizeOf(v)},${v == [1, [2, 3]]},${kind}`',
    ],
    argument: '[1, [2, 3]]',
  }),
];
