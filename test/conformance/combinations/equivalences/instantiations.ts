/**
 * §8.1: a generic declaration at its type arguments is its body with them substituted, for every
 * form a checker type takes (`Type` in src/compiler/checker/types/type/). Each set is one generic
 * function, called with its arguments inferred, then given, beside its instance written out
 * (../spellings.ts). An instantiation collapsing a union, merging members, emptying a meet or
 * deciding a test or a layout is where generic bodies and their instances parted
 * (research/bug-history.md, P2, P6 and P9).
 *
 * The inference variable, a form with no spelling of its own, is every `inferred` member. The error
 * type has no value to run, so its set is a checked one: a generic declaration naming an undeclared
 * type reports what its instance does.
 */

import type { CheckedEquivalence, RunEquivalence } from '../equivalences.ts';
import { instantiationSet } from '../spellings.ts';

export const runSets: readonly RunEquivalence[] = [
  instantiationSet({
    // A primitive: an operator through its trait.
    name: 'instancePrimitive',
    type: 'Int',
    outcome: '14',
    binders: '<T: Addable>',
    typeArguments: [['T', 'Int']],
    head: ({ T }) => `(x: ${T}) -> ${T}`,
    body: () => ['x + x'],
    use: (f) => `${f}(7)`,
  }),
  instantiationSet({
    // A nominal type: a generic struct's field read through its argument.
    name: 'instanceNominal',
    type: 'String',
    outcome: '"kept:a"',
    declarations: ['struct Crate<T> { item: T, label: String }'],
    binders: '<T: Stringable>',
    typeArguments: [['T', 'String']],
    head: ({ T }) => `(c: Crate<${T}>) -> String`,
    body: () => ['`${c.label}:${c.item}`'],
    use: (f) => `${f}(Crate{item: "a", label: "kept"})`,
  }),
  instantiationSet({
    // An enum: a generic variant's payload matched.
    name: 'instanceEnum',
    type: 'Int',
    outcome: '5',
    declarations: ['enum Cubby<T> { Filled(value: T), Empty }'],
    binders: '<T>',
    typeArguments: [['T', 'Int']],
    head: ({ T }) => `(s: Cubby<${T}>, fallback: ${T}) -> ${T}`,
    body: () => ['match s:', '  case Filled(v): v', '  case Empty: fallback'],
    use: (f) => `${f}(Filled(5), 0) + ${f}(Empty, 0)`,
  }),
  instantiationSet({
    // An anonymous struct type holding the parameter.
    name: 'instanceAnonymousStruct',
    type: 'Int',
    outcome: '3',
    binders: '<T>',
    typeArguments: [['T', 'Int']],
    head: ({ T }) => `(p: struct { items: Array<${T}>, extra: Int }) -> Int`,
    body: () => ['p.items.length() + p.extra'],
    use: (f) => `${f}(struct{items: [4, 5], extra: 1})`,
  }),
  instantiationSet({
    // A tuple of two parameters, swapped.
    name: 'instanceTuple',
    type: '(String, Int)',
    outcome: '["b",1]',
    binders: '<A, B>',
    typeArguments: [
      ['A', 'Int'],
      ['B', 'String'],
    ],
    head: ({ A, B }) => `(p: (${A}, ${B})) -> (${B}, ${A})`,
    body: () => ['(p.1, p.0)'],
    use: (f) => `${f}((1, "b"))`,
  }),
  instantiationSet({
    // A function type taking and giving the parameter.
    name: 'instanceFunction',
    type: 'Int',
    outcome: '12',
    binders: '<T>',
    typeArguments: [['T', 'Int']],
    head: ({ T }) => `(f: fn(${T}) -> ${T}, x: ${T}) -> ${T}`,
    body: () => ['f(f(x))'],
    use: (f) => `${f}(fn(n): n * 2, 3)`,
  }),
  instantiationSet({
    // A type parameter passed on to another generic function.
    name: 'instanceTypeParameter',
    type: 'Array<String>',
    outcome: '["x","y"]',
    declarations: ['fn listed<T>(first: T, second: T) -> Array<T>: [first, second]'],
    binders: '<T>',
    typeArguments: [['T', 'String']],
    head: ({ T }) => `(first: ${T}, second: ${T}) -> Array<${T}>`,
    body: ({ T }) => [`listed<${T}>(first, second)`],
    use: (f) => `${f}("x", "y")`,
  }),
  instantiationSet({
    // `any` of a trait the parameter meets: the values boxed.
    name: 'instanceAny',
    type: 'String',
    outcome: '"7;7"',
    declarations: [
      'fn joinedShown(xs: Array<any(Stringable)>) -> String: xs.map { String(it) }.join(";")',
    ],
    binders: '<T: Stringable>',
    typeArguments: [['T', 'Int']],
    head: ({ T }) => `(x: ${T}, y: ${T}) -> Array<any(Stringable)>`,
    body: () => ['[x, y]'],
    use: (f) => `joinedShown(${f}(7, 7))`,
  }),
  instantiationSet({
    // A literal type: a member parameter keeps its literal.
    name: 'instanceLiteral',
    type: 'String',
    outcome: '"draft!"',
    declarations: ['type Stage = "draft" | "sent"'],
    binders: '<S in Stage>',
    typeArguments: [['S', '"draft"']],
    head: ({ S }) => `(s: ${S}) -> String`,
    body: () => ['s + "!"'],
    use: (f) => `${f}("draft")`,
  }),
  instantiationSet({
    // A union the instantiation collapses: `T | String` at `T = String` is `String` (P9).
    name: 'instanceCollapsedUnion',
    type: 'Int',
    outcome: '6',
    binders: '<T: Stringable>',
    typeArguments: [['T', 'String']],
    notInferred: 'a String fills the `String` member, a bare parameter taking a value last (§4.2)',
    head: ({ T }) => `(x: ${T} | String) -> Int`,
    body: () => ['match x:', '  case String: x.length()', '  case _: String(x).length() * 10'],
    use: (f) => `${f}("abc") + ${f}("xyz")`,
  }),
  instantiationSet({
    // An optional union of the parameter, its none tested.
    name: 'instanceOptional',
    type: 'Int',
    outcome: '9',
    declarations: ['fn absent() -> Int?: none'],
    binders: '<T>',
    typeArguments: [['T', 'Int']],
    head: ({ T }) => `(x: ${T}?, fallback: ${T}) -> ${T}`,
    body: () => ['if x is None: fallback else: x'],
    use: (f) => `${f}(absent(), 4) + ${f}(5, 0)`,
  }),
  instantiationSet({
    // A union the instantiation nests: `T?` at `T = Int?` is `Int?`, none once (§4.2).
    name: 'instanceNestedOptional',
    type: 'Int',
    outcome: '1',
    declarations: ['fn items() -> Array<Int?>: [1, none, 3]'],
    binders: '<T>',
    typeArguments: [['T', 'Int?']],
    head: ({ T }) => `(xs: Array<${T}?>) -> Int`,
    body: () => ['xs.filter { it is None }.length()'],
    use: (f) => `${f}(items())`,
  }),
  instantiationSet({
    // A meet of the parameter with a type: at that type it is the type itself.
    name: 'instanceMeet',
    type: 'Int',
    outcome: '8',
    binders: '<T>',
    typeArguments: [['T', 'Int']],
    head: ({ T }) => `(x: ${T} & Int) -> Int`,
    body: () => ['x + 1'],
    use: (f) => `${f}(7)`,
  }),
  instantiationSet({
    // A difference taking none out of the parameter: `T - None` at `T = Int?` is `Int`.
    name: 'instanceDifference',
    type: 'Int',
    outcome: '12',
    declarations: ['fn absent() -> Int?: none', 'fn presentSeven() -> Int?: 7'],
    binders: '<T>',
    typeArguments: [['T', 'Int?']],
    head: ({ T }) => `(x: ${T}, fallback: ${T} - None) -> ${T} - None`,
    body: () => ['if x is None: fallback else: x'],
    use: (f) => `${f}(absent(), 5) + ${f}(presentSeven(), 0)`,
  }),
  instantiationSet({
    // An associated type read through the parameter's trait.
    name: 'instanceAssociated',
    type: 'String',
    outcome: '"#42"',
    declarations: [
      'trait Keyed { type Key: Stringable, fn key(self: Self) -> Self.Key }',
      'struct Account { id: Int, type Key = Int }',
      'fn key(self: Account) -> Int: self.id',
    ],
    binders: '<A: Keyed>',
    typeArguments: [['A', 'Account']],
    head: ({ A }) => `(item: ${A}) -> String`,
    body: ({ A }) => [`const k: ${A}.Key = item.key()`, '`#${k}`'],
    use: (f) => `${f}(Account{id: 42})`,
  }),
  instantiationSet({
    // A field's type read by its key, `S["x"]`, under a shape.
    name: 'instanceFieldOf',
    type: 'Int',
    outcome: '6',
    declarations: ['struct Spot { x: Int, y: Int }'],
    binders: '<S: { x: Int }>',
    typeArguments: [['S', 'Spot']],
    head: ({ S }) => `(s: ${S}) -> ${S}["x"]`,
    body: () => ['s.x'],
    use: (f) => `${f}(Spot{x: 6, y: 1})`,
  }),
  instantiationSet({
    // The keys of a shape's subject, `keyof(S)`, as a field loop gives them.
    name: 'instanceKeys',
    type: 'Array<String>',
    outcome: '["x","y"]',
    declarations: ['struct Spot { x: Int, y: Int }'],
    binders: '<S: {}>',
    typeArguments: [['S', 'Spot']],
    head: ({ S }) => `(s: ${S}) -> Array<String>`,
    body: ({ S }) => [
      `const keys: Array<keyof(${S})> = [for k, _ in ...s: k]`,
      'keys.map { String(it) }',
    ],
    use: (f) => `${f}(Spot{x: 1, y: 2})`,
  }),
  instantiationSet({
    // A mapped type over a shape's keys, built by a struct comprehension.
    name: 'instanceMapped',
    type: 'Int',
    outcome: '3',
    declarations: ['struct Spot { x: Int, y: Int }'],
    binders: '<S: {}>',
    typeArguments: [['S', 'Spot']],
    head: ({ S }) => `(s: ${S}) -> { [F in keyof(${S})]: ${S}[F] }`,
    body: () => ['struct{for k, v in ...s: [k]: v}'],
    use: (f) => `{ const c = ${f}(Spot{x: 1, y: 2}); c.x + c.y }`,
  }),
  instantiationSet({
    // A type `match` the instantiation decides.
    name: 'instanceMatch',
    type: 'String',
    outcome: '"named"',
    declarations: ['type Named<T> = match T:', '  case Int: String', '  case _: Bool'],
    binders: '<T>',
    typeArguments: [['T', 'Int']],
    head: ({ T }) => `(x: ${T} & Int, n: Named<${T} & Int>) -> Named<${T} & Int>`,
    body: () => ['n'],
    use: (f) => `${f}(1, "named")`,
  }),
  instantiationSet({
    // A recursive alias over the parameter, flattened through its recursion.
    name: 'instanceRecursive',
    type: 'Int',
    outcome: '10',
    declarations: [
      'type Nest<T> = T | Array<Nest<T>>',
      'fn total(xs: Array<Int>) -> Int: xs.reduce(0, fn(acc, x): acc + x)',
    ],
    binders: '<T>',
    typeArguments: [['T', 'Int']],
    head: ({ T }) => `(n: Nest<${T}>) -> Array<${T}>`,
    body: ({ T }, self) => [
      'match n:',
      `  case Array<Nest<${T}>>: n.flatMap { ${self}(it) }`,
      '  case _: [n]',
    ],
    use: (f) => `total(${f}([1, [2, [3]], 4]))`,
  }),
];

export const checkedSets: readonly CheckedEquivalence[] = [
  {
    // The error type: a parameter typed by an undeclared name.
    name: 'instanceErrorType',
    codes: [4000],
    members: {
      generic: ['fn kept<T>(x: T, y: Missing) -> T: x', 'fn subject() -> Int: kept(1, 2)'],
      instance: ['fn keptInt(x: Int, y: Missing) -> Int: x', 'fn subject() -> Int: keptInt(1, 2)'],
    },
  },
  {
    // A misfit at a generic call is the misfit at its instance.
    name: 'instanceMisfit',
    codes: [5001],
    members: {
      given: [
        'fn firstOf<T>(xs: Array<T>, fallback: T) -> T: xs.at(0) ?? fallback',
        'fn subject() -> Int: firstOf<Int>([1], "x")',
      ],
      instance: [
        'fn firstOfInt(xs: Array<Int>, fallback: Int) -> Int: xs.at(0) ?? fallback',
        'fn subject() -> Int: firstOfInt([1], "x")',
      ],
    },
  },
];
