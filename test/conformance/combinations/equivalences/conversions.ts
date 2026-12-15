/**
 * A value seen as a wider type is rebuilt as one where the wider type's layout differs (§8.1 "Below
 * is set inclusion", §5.2): `Array<Int>` as `Array<Int?>`, a map's values, a tuple's items, a
 * generic struct's argument, a declared struct as an anonymous one. However the wider type is
 * reached (an argument, an annotation, a field, a result, an inferred argument), the rebuilt value
 * reads as the one built at the wider type to begin with. Writes through a rebuilt copy are §7.2's,
 * not here.
 */

import type { RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // `Array<Int>` as `Array<Int?>`.
    name: 'widerArray',
    type: 'String',
    outcome: '"2,3,[1,2]"',
    declarations: [
      "import * as json from '/std/json'",
      'fn readLoose(xs: Array<Int?>) -> String:',
      '  `${xs.filter { it is not None }.length()},${xs.reduce(0, fn(acc, x): acc + (x ?? 0))},${json.stringify(xs)}`',
      'fn widenedResult(xs: Array<Int>) -> Array<Int?>: xs',
      'struct Loose { items: Array<Int?> }',
    ],
    members: {
      argument: 'readLoose([1, 2])',
      annotated: '{ const w: Array<Int?> = [1, 2] as Array<Int>; readLoose(w) }',
      result: 'readLoose(widenedResult([1, 2]))',
      field: 'readLoose(Loose{items: widenedResult([1, 2])}.items)',
      built: '{ const w: Array<Int?> = [1, 2]; readLoose(w) }',
    },
  },
  {
    // `Map<String, Int>` as `Map<String, Int?>`.
    name: 'widerMap',
    type: 'String',
    outcome: '"1,5"',
    declarations: [
      'fn readLooseMap(m: Map<String, Int?>) -> String: `${m.size()},${m["a"] ?? 0}`',
      'fn narrowMap() -> Map<String, Int>: ["a": 5]',
    ],
    members: {
      argument: 'readLooseMap(narrowMap())',
      annotated: '{ const w: Map<String, Int?> = narrowMap(); readLooseMap(w) }',
      built: '{ const w: Map<String, Int?> = ["a": 5]; readLooseMap(w) }',
    },
  },
  {
    // A tuple's item widened: `(Int, String)` as `(Int?, String)`.
    name: 'widerTuple',
    type: 'String',
    outcome: '"1/a"',
    declarations: [
      'fn shownPair(p: (Int?, String)) -> String: `${p.0 ?? -1}/${p.1}`',
      'fn narrowPair() -> (Int, String): (1, "a")',
    ],
    members: {
      argument: 'shownPair(narrowPair())',
      annotated: '{ const w: (Int?, String) = narrowPair(); shownPair(w) }',
      built: '{ const w: (Int?, String) = (1, "a"); shownPair(w) }',
    },
  },
  {
    // A generic struct's argument widened: `Bag<Int>` as `Bag<Int?>`, its items rebuilt.
    name: 'widerGenericStruct',
    type: 'String',
    outcome: '"2,{\\"items\\":[1,2]}"',
    declarations: [
      "import * as json from '/std/json'",
      'struct Bag<T> { items: Array<T> }',
      'fn readBag(b: Bag<Int?>) -> String: `${b.items.length()},${json.stringify(b)}`',
      'fn narrowBag() -> Bag<Int>: Bag{items: [1, 2]}',
    ],
    members: {
      argument: 'readBag(narrowBag())',
      annotated: '{ const w: Bag<Int?> = narrowBag(); readBag(w) }',
      built: '{ const w: Bag<Int?> = Bag{items: [1, 2]}; readBag(w) }',
    },
  },
  {
    // A declared struct expected as an anonymous struct type is rebuilt as one (§5.2).
    name: 'structAsAnonymous',
    type: 'String',
    outcome: '"1,2,{\\"x\\":1,\\"y\\":2}"',
    declarations: [
      "import * as json from '/std/json'",
      'struct Plot { x: Int, y: Int }',
      'fn plotted(p: struct { x: Int, y: Int }) -> String: `${p.x},${p.y},${json.stringify(p)}`',
    ],
    members: {
      declared: 'plotted(Plot{x: 1, y: 2})',
      annotated: '{ const p: struct { x: Int, y: Int } = Plot{x: 1, y: 2}; plotted(p) }',
      anonymous: 'plotted(struct{x: 1, y: 2})',
    },
  },
  {
    // An inferred type argument settling on the wider type rebuilds the narrower argument.
    name: 'widerInferred',
    type: 'Int',
    outcome: '3',
    declarations: [
      'fn joinedWith<T>(xs: Array<T>, extra: T) -> Array<T>: [...xs, extra]',
      'fn absentNumber() -> Int?: none',
      'fn narrowNumbers() -> Array<Int>: [1, 2]',
    ],
    members: {
      inferred: 'joinedWith(narrowNumbers(), absentNumber()).length()',
      given: 'joinedWith<Int?>(narrowNumbers(), absentNumber()).length()',
      built: '{ const xs: Array<Int?> = [1, 2]; joinedWith(xs, absentNumber()).length() }',
    },
  },
];
