/**
 * A literal typed by what it is expected to be, wherever the expectation comes from (§3.1, §3.3,
 * §6.3, §7.1): an annotation, a parameter, a result, a field, an element, a map value, a default or
 * a branch; and siblings typed alike in whatever order they stand. Literal typing against expected
 * types, overloads and inference is where the checker churned most (research/bug-history.md, P7).
 */

import type { CheckedEquivalence, RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // An int literal expected as a `Float` is that float, wherever the expectation is written.
    name: 'intLiteralAsFloat',
    type: 'Float',
    outcome: '1.5',
    declarations: [
      'fn half(x: Float) -> Float: x / 2.0',
      'struct Meter { level: Float }',
      'fn threeAsFloat() -> Float: 3',
      'fn defaulted(x: Float = 3) -> Float: x',
    ],
    members: {
      argument: 'half(3)',
      annotated: '{ const v: Float = 3; half(v) }',
      result: 'half(threeAsFloat())',
      field: 'half(Meter{level: 3}.level)',
      element: '{ const xs: Array<Float> = [3]; half(xs[0]) }',
      mapValue: '{ const m: Map<String, Float> = ["k": 3]; half(m["k"] ?? 0.0) }',
      defaulted: 'half(defaulted())',
      branch: '{ const v: Float = (if true: 3 else: 4); half(v) }',
    },
  },
  {
    // A string literal expected as a literal union is that member, wherever the expectation is.
    name: 'stringLiteralAsMember',
    type: 'String',
    outcome: '"sent!"',
    declarations: [
      'type Stage = "draft" | "sent"',
      'fn stageMarked(s: Stage) -> String: s + "!"',
      'struct Doc { stage: Stage }',
      'fn sentStage() -> Stage: "sent"',
    ],
    members: {
      argument: 'stageMarked("sent")',
      annotated: '{ const v: Stage = "sent"; stageMarked(v) }',
      result: 'stageMarked(sentStage())',
      field: 'stageMarked(Doc{stage: "sent"}.stage)',
      element: '{ const xs: Array<Stage> = ["sent"]; stageMarked(xs[0]) }',
      branch: '{ const v: Stage = (if true: "sent" else: "draft"); stageMarked(v) }',
    },
  },
  {
    // An array's literal items join to one type whatever their order, its overload chosen by it.
    name: 'siblingOrder',
    type: 'String',
    outcome: '"float:3.5"',
    declarations: [
      'fn kindsOf(xs: Array<Int>) -> String: `int:${xs.length()}`',
      'fn kindsOf(xs: Array<Float>) -> String: `float:${xs.reduce(0.0, fn(acc, x): acc + x)}`',
    ],
    members: {
      intFirst: 'kindsOf([1, 2.5])',
      floatFirst: 'kindsOf([2.5, 1])',
      bound: '{ const xs = [1, 2.5]; kindsOf(xs) }',
      annotated: '{ const xs: Array<Float> = [1, 2.5]; kindsOf(xs) }',
    },
  },
  {
    // A literal into an optional: the value it is expected inside, however it gets there.
    name: 'literalIntoOptional',
    type: 'Int',
    outcome: '8',
    declarations: [
      'fn orZero(x: Int?) -> Int: x ?? 0',
      'struct Slotted { n: Int? }',
      'fn four() -> Int?: 4',
    ],
    members: {
      argument: 'orZero(4) + orZero(4)',
      annotated: '{ const v: Int? = 4; orZero(v) + orZero(v) }',
      field: 'orZero(Slotted{n: 4}.n) + orZero(four())',
      element: '{ const xs: Array<Int?> = [4, none]; orZero(xs[0]) + orZero(four()) }',
    },
  },
  {
    // A literal giving a type argument: inferred from it, given, or from an annotated value.
    name: 'literalInference',
    type: 'Float',
    outcome: '2.5',
    declarations: ['fn firstOr<T>(xs: Array<T>, fallback: T) -> T: xs.at(0) ?? fallback'],
    members: {
      inferred: 'firstOr([2.5], 1)',
      given: 'firstOr<Float>([2.5], 1)',
      annotated: '{ const xs: Array<Float> = [2.5]; firstOr(xs, 1) }',
    },
  },
  {
    // A spread beside literals into an expected array: the spread items and the literals typed as
    // one.
    name: 'spreadBesideLiterals',
    type: 'Int',
    outcome: '2',
    declarations: [
      'fn presentCount(xs: Array<Int?>) -> Int: xs.filter { it is not None }.length()',
    ],
    members: {
      spreadFirst: '{ const xs: Array<Int> = [1]; presentCount([...xs, none, 2]) }',
      spreadLast: '{ const xs: Array<Int> = [1]; presentCount([none, 2, ...xs]) }',
      written: 'presentCount([1, none, 2])',
    },
  },
];

export const checkedSets: readonly CheckedEquivalence[] = [
  {
    // A literal that isn't the expected type is one error wherever the expectation is written.
    name: 'literalMismatch',
    codes: [5001],
    declarations: ['fn wanted(x: Int) -> Int: x', 'struct Gauge { level: Int }'],
    members: {
      argument: ['fn subject() -> Int: wanted("x")'],
      annotated: ['fn subject() -> Int:', '  const v: Int = "x"', '  v'],
      result: ['fn subject() -> Int: "x"'],
      field: ['fn subject() -> Int: Gauge{level: "x"}.level'],
    },
  },
  {
    // A string outside a literal union is one error wherever the union is expected.
    name: 'memberMismatch',
    codes: [5001],
    declarations: ['type Stage = "draft" | "sent"', 'fn stageKept(s: Stage) -> Stage: s'],
    members: {
      argument: ['fn subject() -> Stage: stageKept("lost")'],
      annotated: ['fn subject() -> Stage:', '  const v: Stage = "lost"', '  v'],
      result: ['fn subject() -> Stage: "lost"'],
      boundFirst: ['fn subject() -> Stage:', '  const s = "lost"', '  stageKept(s)'],
    },
  },
];
