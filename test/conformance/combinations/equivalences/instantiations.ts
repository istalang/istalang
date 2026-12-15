/**
 * A generic declaration at its type arguments is its body with them substituted (§8.1), for every
 * form a checker type takes (`Type` in src/compiler/checker/types/type/): each set calls one
 * generic function with its argument inferred, then given, beside the same function written out by
 * hand at that argument. An instantiation that collapses a union, merges members, empties a meet or
 * decides a test or a layout is where generic bodies and their instances parted
 * (research/bug-history.md, P2, P6 and P9).  A form with no spelling of its own stands in another's
 * set: an inference variable is every `inferred` member. An error type has no value to run, so its
 * set is a checked one: a generic declaration naming an undeclared type reports what its instance
 * written out does.
 */

import type { CheckedEquivalence, RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // A primitive: an operator through its trait in a generic body is the operator at `Int`.
    name: 'instancePrimitive',
    type: 'Int',
    outcome: '14',
    declarations: [
      'fn doubled<T: Addable>(x: T) -> T: x + x',
      'fn doubledInt(x: Int) -> Int: x + x',
    ],
    members: {
      inferred: 'doubled(7)',
      explicit: 'doubled<Int>(7)',
      substituted: 'doubledInt(7)',
    },
  },
  {
    // A nominal type: a generic struct's field read through its type argument.
    name: 'instanceNominal',
    type: 'String',
    outcome: '"kept:a"',
    declarations: [
      'struct Crate<T> { item: T, label: String }',
      'fn opened<T: Stringable>(c: Crate<T>) -> String: `${c.label}:${c.item}`',
      'fn openedString(c: Crate<String>) -> String: `${c.label}:${c.item}`',
    ],
    members: {
      inferred: 'opened(Crate{item: "a", label: "kept"})',
      explicit: 'opened<String>(Crate{item: "a", label: "kept"})',
      substituted: 'openedString(Crate{item: "a", label: "kept"})',
    },
  },
  {
    // An enum: a generic variant's payload matched in a generic body.
    name: 'instanceEnum',
    type: 'Int',
    outcome: '5',
    declarations: [
      'enum Cubby<T> { Filled(value: T), Empty }',
      'fn filledOr<T>(s: Cubby<T>, fallback: T) -> T:',
      '  match s:',
      '    case Filled(v): v',
      '    case Empty: fallback',
      'fn filledOrInt(s: Cubby<Int>, fallback: Int) -> Int:',
      '  match s:',
      '    case Filled(v): v',
      '    case Empty: fallback',
    ],
    members: {
      inferred: 'filledOr(Filled(5), 0) + filledOr(Empty, 0)',
      explicit: 'filledOr<Int>(Filled(5), 0) + filledOr<Int>(Empty, 0)',
      substituted: 'filledOrInt(Filled(5), 0) + filledOrInt(Empty, 0)',
    },
  },
  {
    // An anonymous struct type holding the parameter.
    name: 'instanceAnonymousStruct',
    type: 'Int',
    outcome: '3',
    declarations: [
      'fn countOf<T>(p: struct { items: Array<T>, extra: Int }) -> Int: p.items.length() + p.extra',
      'fn countOfInt(p: struct { items: Array<Int>, extra: Int }) -> Int: p.items.length() + p.extra',
    ],
    members: {
      inferred: 'countOf(struct{items: [4, 5], extra: 1})',
      explicit: 'countOf<Int>(struct{items: [4, 5], extra: 1})',
      substituted: 'countOfInt(struct{items: [4, 5], extra: 1})',
    },
  },
  {
    // A tuple of two parameters, swapped.
    name: 'instanceTuple',
    type: '(String, Int)',
    outcome: '["b",1]',
    declarations: [
      'fn swapped<A, B>(p: (A, B)) -> (B, A): (p.1, p.0)',
      'fn swappedIntString(p: (Int, String)) -> (String, Int): (p.1, p.0)',
    ],
    members: {
      inferred: 'swapped((1, "b"))',
      explicit: 'swapped<Int, String>((1, "b"))',
      substituted: 'swappedIntString((1, "b"))',
    },
  },
  {
    // A function type taking and giving the parameter.
    name: 'instanceFunction',
    type: 'Int',
    outcome: '12',
    declarations: [
      'fn twiceApplied<T>(f: fn(T) -> T, x: T) -> T: f(f(x))',
      'fn twiceAppliedInt(f: fn(Int) -> Int, x: Int) -> Int: f(f(x))',
    ],
    members: {
      inferred: 'twiceApplied(fn(n): n * 2, 3)',
      explicit: 'twiceApplied<Int>(fn(n): n * 2, 3)',
      substituted: 'twiceAppliedInt(fn(n): n * 2, 3)',
    },
  },
  {
    // A type parameter passed on to another generic function.
    name: 'instanceTypeParameter',
    type: 'Array<String>',
    outcome: '["x","y"]',
    declarations: [
      'fn listed<T>(first: T, second: T) -> Array<T>: [first, second]',
      'fn passedOn<T>(first: T, second: T) -> Array<T>: listed(first, second)',
      'fn passedOnString(first: String, second: String) -> Array<String>: listed<String>(first, second)',
    ],
    members: {
      inferred: 'passedOn("x", "y")',
      explicit: 'passedOn<String>("x", "y")',
      substituted: 'passedOnString("x", "y")',
    },
  },
  {
    // `any` of a trait the parameter meets: the value boxed in a generic body.
    name: 'instanceAny',
    type: 'String',
    outcome: '"7;7"',
    declarations: [
      'fn boxed<T: Stringable>(x: T) -> Array<any(Stringable)>: [x, x]',
      'fn boxedInt(x: Int) -> Array<any(Stringable)>: [x, x]',
      'fn joinedShown(xs: Array<any(Stringable)>) -> String: xs.map { String(it) }.join(";")',
    ],
    members: {
      inferred: 'joinedShown(boxed(7))',
      explicit: 'joinedShown(boxed<Int>(7))',
      substituted: 'joinedShown(boxedInt(7))',
    },
  },
  {
    // A literal type bounding the parameter: a member parameter keeps its literal.
    name: 'instanceLiteral',
    type: 'String',
    outcome: '"draft!"',
    declarations: [
      'type Stage = "draft" | "sent"',
      'fn stageMarkedGeneric<S in Stage>(s: S) -> String: s + "!"',
      'fn markedDraft(s: "draft") -> String: s + "!"',
    ],
    members: {
      inferred: 'stageMarkedGeneric("draft")',
      explicit: 'stageMarkedGeneric<"draft">("draft")',
      substituted: 'markedDraft("draft")',
    },
  },
  {
    // A union an instantiation collapses: `T | String` at `T = String` is `String` (P9). A String
    // fills the `String` member, a bare parameter taking a value last, so `T` is given.
    name: 'instanceCollapsedUnion',
    type: 'Int',
    outcome: '6',
    declarations: [
      'fn widthOf<T: Stringable>(x: T | String) -> Int:',
      '  match x:',
      '    case String: x.length()',
      '    case _: String(x).length() * 10',
      'fn widthOfString(x: String) -> Int:',
      '  match x:',
      '    case String: x.length()',
      '    case _: String(x).length() * 10',
    ],
    members: {
      explicit: 'widthOf<String>("abc") + widthOf<String>("xyz")',
      substituted: 'widthOfString("abc") + widthOfString("xyz")',
    },
  },
  {
    // An optional union of the parameter, its none tested in the generic body.
    name: 'instanceOptional',
    type: 'Int',
    outcome: '9',
    declarations: [
      'fn orFallback<T>(x: T?, fallback: T) -> T: if x is None: fallback else: x',
      'fn orFallbackInt(x: Int?, fallback: Int) -> Int: if x is None: fallback else: x',
      'fn absent() -> Int?: none',
    ],
    members: {
      inferred: 'orFallback(absent(), 4) + orFallback(5, 0)',
      explicit: 'orFallback<Int>(absent(), 4) + orFallback<Int>(5, 0)',
      substituted: 'orFallbackInt(absent(), 4) + orFallbackInt(5, 0)',
    },
  },
  {
    // A union an instantiation makes nested: `T?` at `T = Int?` is `Int?`, none once (§4.2).
    name: 'instanceNestedOptional',
    type: 'Int',
    outcome: '1',
    declarations: [
      'fn noneCount<T>(xs: Array<T?>) -> Int: xs.filter { it is None }.length()',
      'fn noneCountInt(xs: Array<Int?>) -> Int: xs.filter { it is None }.length()',
      'fn items() -> Array<Int?>: [1, none, 3]',
    ],
    members: {
      inferred: 'noneCount(items())',
      explicit: 'noneCount<Int?>(items())',
      substituted: 'noneCountInt(items())',
    },
  },
  {
    // A meet of the parameter with a declared type: at that type it is the type itself.
    name: 'instanceMeet',
    type: 'Int',
    outcome: '8',
    declarations: [
      'fn plusOne<T>(x: T & Int) -> Int: x + 1',
      'fn plusOneInt(x: Int) -> Int: x + 1',
    ],
    members: {
      inferred: 'plusOne(7)',
      explicit: 'plusOne<Int>(7)',
      substituted: 'plusOneInt(7)',
    },
  },
  {
    // A difference taking none out of the parameter: `T - None` at `T = Int?` is `Int`.
    name: 'instanceDifference',
    type: 'Int',
    outcome: '12',
    declarations: [
      'fn presentOr<T>(x: T, fallback: T - None) -> T - None: if x is None: fallback else: x',
      'fn presentOrInt(x: Int?, fallback: Int) -> Int: if x is None: fallback else: x',
      'fn absent() -> Int?: none',
    ],
    members: {
      inferred: 'presentOr(absent(), 5) + presentOr(7 as Int?, 0)',
      explicit: 'presentOr<Int?>(absent(), 5) + presentOr<Int?>(7, 0)',
      substituted: 'presentOrInt(absent(), 5) + presentOrInt(7, 0)',
    },
  },
  {
    // An associated type read through the parameter's trait.
    name: 'instanceAssociated',
    type: 'String',
    outcome: '"#42"',
    declarations: [
      'trait Keyed { type Key: Stringable, fn key(self: Self) -> Self.Key }',
      'struct Account { id: Int, type Key = Int }',
      'fn key(self: Account) -> Int: self.id',
      'fn tagged<A: Keyed>(item: A) -> String:',
      '  const k: A.Key = item.key()',
      '  `#${k}`',
      'fn taggedAccount(item: Account) -> String:',
      '  const k: Int = item.key()',
      '  `#${k}`',
    ],
    members: {
      inferred: 'tagged(Account{id: 42})',
      explicit: 'tagged<Account>(Account{id: 42})',
      substituted: 'taggedAccount(Account{id: 42})',
    },
  },
  {
    // A field's type read by its key, `S["x"]`, under a shape.
    name: 'instanceFieldOf',
    type: 'Int',
    outcome: '6',
    declarations: [
      'struct Spot { x: Int, y: Int }',
      'fn xOf<S: { x: Int }>(s: S) -> S["x"]: s.x',
      'fn xOfSpot(s: Spot) -> Int: s.x',
    ],
    members: {
      inferred: 'xOf(Spot{x: 6, y: 1})',
      explicit: 'xOf<Spot>(Spot{x: 6, y: 1})',
      substituted: 'xOfSpot(Spot{x: 6, y: 1})',
    },
  },
  {
    // The keys of a shape's subject, `keyof(S)`, as values read in a field loop.
    name: 'instanceKeys',
    type: 'Array<String>',
    outcome: '["x","y"]',
    declarations: [
      'struct Spot { x: Int, y: Int }',
      'fn fieldKeysOf<S: {}>(s: S) -> Array<String>: [for k, _ in ...s: String(k)]',
      'fn keysOfSpot(s: Spot) -> Array<String>: [for k, _ in ...s: String(k)]',
    ],
    members: {
      inferred: 'fieldKeysOf(Spot{x: 1, y: 2})',
      explicit: 'fieldKeysOf<Spot>(Spot{x: 1, y: 2})',
      substituted: 'keysOfSpot(Spot{x: 1, y: 2})',
    },
  },
  {
    // A mapped type over a shape's keys, built by a struct comprehension.
    name: 'instanceMapped',
    type: 'Int',
    outcome: '3',
    declarations: [
      'struct Spot { x: Int, y: Int }',
      'fn copied<S: {}>(s: S) -> { [F in keyof(S)]: S[F] }: struct{for k, v in ...s: [k]: v}',
      'fn copiedSpot(s: Spot) -> struct { x: Int, y: Int }: struct{for k, v in ...s: [k]: v}',
    ],
    members: {
      inferred: '{ const c = copied(Spot{x: 1, y: 2}); c.x + c.y }',
      explicit: '{ const c = copied<Spot>(Spot{x: 1, y: 2}); c.x + c.y }',
      substituted: '{ const c = copiedSpot(Spot{x: 1, y: 2}); c.x + c.y }',
    },
  },
  {
    // A type `match` the instantiation decides.
    name: 'instanceMatch',
    type: 'String',
    outcome: '"named"',
    declarations: [
      'type Named<T> = match T:',
      '  case Int: String',
      '  case _: Bool',
      'fn named<T>(x: T & Int, n: Named<T & Int>) -> Named<T & Int>: n',
      'fn namedInt(x: Int, n: String) -> String: n',
    ],
    members: {
      inferred: 'named(1, "named")',
      explicit: 'named<Int>(1, "named")',
      substituted: 'namedInt(1, "named")',
    },
  },
  {
    // A recursive alias over the parameter, summed through its recursion.
    name: 'instanceRecursive',
    type: 'Int',
    outcome: '10',
    declarations: [
      'type Nest<T> = T | Array<Nest<T>>',
      'fn flattened<T>(n: Nest<T>) -> Array<T>:',
      '  match n:',
      '    case Array<Nest<T>>: n.flatMap { flattened(it) }',
      '    case _: [n]',
      'type NestInt = Int | Array<NestInt>',
      'fn flattenedInt(n: NestInt) -> Array<Int>:',
      '  match n:',
      '    case Array<NestInt>: n.flatMap { flattenedInt(it) }',
      '    case Int: [n]',
      'fn total(xs: Array<Int>) -> Int: xs.reduce(0, fn(acc, x): acc + x)',
    ],
    members: {
      inferred: 'total(flattened<Int>([1, [2, [3]], 4]))',
      substituted: 'total(flattenedInt([1, [2, [3]], 4]))',
    },
  },
];

export const checkedSets: readonly CheckedEquivalence[] = [
  {
    // An error type: a parameter typed by an undeclared name, in a generic and in its instance.
    name: 'instanceErrorType',
    codes: [4000],
    members: {
      generic: ['fn kept<T>(x: T, y: Missing) -> T: x', 'fn subject() -> Int: kept(1, 2)'],
      substituted: [
        'fn keptInt(x: Int, y: Missing) -> Int: x',
        'fn subject() -> Int: keptInt(1, 2)',
      ],
    },
  },
];
