/**
 * Generic ≡ instantiated where two type forms meet (§4.6, §5.2, §8.1, §8.6): a type `match`
 * distributing over a union argument, a key parameter reading a field by its own type, a mapped
 * type whose entries an optional wraps, a generic body at `Never`, a closure carrying a generic
 * value out, and a match an instantiation makes exhaustive. Forms met one at a time pass where
 * their meeting didn't (research/bug-history.md, P2, P6 and P9).
 */

import type { RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // A type `match` over a union argument distributes, member by member (§4.6).
    name: 'matchDistributes',
    type: 'String',
    outcome: '"s:a,b:true"',
    declarations: [
      'type Picked<T> = match T:',
      '  case Int: String',
      '  case _: Bool',
      'fn shownBoth<T>(x: T, first: Picked<T>, second: Picked<T>) -> (Picked<T>, Picked<T>): (first, second)',
      'fn shownBothAt(x: Int | Float, first: String | Bool, second: String | Bool) -> (String | Bool, String | Bool):',
      '  (first, second)',
      'fn either(v: String | Bool) -> String: if v is String: `s:${v}` else: `b:${v}`',
    ],
    members: {
      given: '{ const p = shownBoth<Int | Float>(1, "a", true); `${either(p.0)},${either(p.1)}` }',
      substituted: '{ const p = shownBothAt(1, "a", true); `${either(p.0)},${either(p.1)}` }',
    },
  },
  {
    // A key parameter reads its field at the field's own type, `S[K]` (§5.2).
    name: 'keyedRead',
    type: 'Int',
    outcome: '5',
    declarations: [
      'struct Dims { w: Int, h: Int }',
      'fn fieldAt<S: {}, K in keyof(S)>(s: S, k: K) -> S[K]: s[k]',
      'fn widthAt(s: Dims) -> Int: s["w"]',
    ],
    members: {
      inferred: 'fieldAt(Dims{w: 2, h: 3}, "w") + fieldAt(Dims{w: 2, h: 3}, "h")',
      given:
        'fieldAt<Dims, "w">(Dims{w: 2, h: 3}, "w") + fieldAt<Dims, "h">(Dims{w: 2, h: 3}, "h")',
      substituted: 'widthAt(Dims{w: 2, h: 3}) + Dims{w: 2, h: 3}.h',
    },
  },
  {
    // A mapped type whose entries an optional wraps, filled from every field.
    name: 'mappedOptional',
    type: 'Int',
    outcome: '5',
    declarations: [
      'struct Dims { w: Int, h: Int }',
      'fn loosened<S: {}>(s: S) -> { [F in keyof(S)]: S[F]? }: struct{for k, v in ...s: [k]: v}',
      'fn loosenedDims(s: Dims) -> struct { w: Int?, h: Int? }: struct{w: s.w, h: s.h}',
    ],
    members: {
      inferred: '{ const l = loosened(Dims{w: 2, h: 3}); (l.w ?? 0) + (l.h ?? 0) }',
      given: '{ const l = loosened<Dims>(Dims{w: 2, h: 3}); (l.w ?? 0) + (l.h ?? 0) }',
      substituted: '{ const l = loosenedDims(Dims{w: 2, h: 3}); (l.w ?? 0) + (l.h ?? 0) }',
    },
  },
  {
    // A generic body at `Never`: an empty array of it, nothing in it ever read (§4.1).
    name: 'atNever',
    type: 'Int',
    outcome: '0',
    declarations: [
      'fn counted<T: Stringable>(xs: Array<T>) -> Int: xs.map { String(it) }.length()',
      'fn countedNever(xs: Array<Never>) -> Int: xs.length()',
    ],
    members: {
      given: 'counted<Never>([])',
      annotated: '{ const xs: Array<Never> = []; counted(xs) }',
      substituted: 'countedNever([])',
    },
  },
  {
    // A closure carrying a generic value out of its function, called at the instance.
    name: 'closureCarriesGeneric',
    type: 'String',
    outcome: '"k:k"',
    declarations: [
      'fn doubler<T: Stringable>(x: T) -> fn() -> String: fn(): `${x}:${x}`',
      'fn doublerString(x: String) -> fn() -> String: fn(): `${x}:${x}`',
    ],
    members: {
      inferred: 'doubler("k")()',
      given: 'doubler<String>("k")()',
      substituted: 'doublerString("k")()',
    },
  },
  {
    // A match over `T?` whose `case None` and `case _` cover it at every instance.
    name: 'exhaustiveAtInstance',
    type: 'String',
    outcome: '"none,some,none"',
    declarations: [
      'fn presence<T>(x: T?) -> String:',
      '  match x:',
      '    case None: "none"',
      '    case _: "some"',
      'fn presenceInt(x: Int?) -> String:',
      '  match x:',
      '    case None: "none"',
      '    case _: "some"',
      'fn noInt() -> Int?: none',
    ],
    members: {
      inferred: '`${presence(noInt())},${presence(1)},${presence<Int?>(noInt())}`',
      substituted: '`${presenceInt(noInt())},${presenceInt(1)},${presenceInt(noInt())}`',
    },
  },
  {
    // A tuple pattern parameter in a generic function.
    name: 'tuplePatternParameter',
    type: '(String, Int)',
    outcome: '["b",1]',
    declarations: [
      'fn flipped<A, B>((a, b): (A, B)) -> (B, A): (b, a)',
      'fn flippedIntString((a, b): (Int, String)) -> (String, Int): (b, a)',
    ],
    members: {
      inferred: 'flipped((1, "b"))',
      given: 'flipped<Int, String>((1, "b"))',
      substituted: 'flippedIntString((1, "b"))',
    },
  },
  {
    // A parameter default naming the type parameter, filled at the instance.
    name: 'genericDefault',
    type: 'Int',
    outcome: '1',
    declarations: [
      'fn withRest<T>(first: T, rest: Array<T> = []) -> Int: rest.length() + 1',
      'fn withRestInt(first: Int, rest: Array<Int> = []) -> Int: rest.length() + 1',
    ],
    members: {
      inferred: 'withRest(5)',
      given: 'withRest<Int>(5)',
      substituted: 'withRestInt(5)',
    },
  },
];
