/**
 * §8.1 where the instantiation decides something the generic body leaves open: a literal merged
 * into its base, a test or a pattern the argument settles, items rebuilt as a wider type, `==`, a
 * codec, a default, a write or a key read through a shape, a witness at a union, a type `match`
 * distributing, a mapped type, `Never`, a closure carrying a generic value out, and exhaustiveness.
 * Each set is one generic function beside its instance (../spellings.ts). The checker judges a
 * generic body once, and these are the decisions its instances took apart from it
 * (research/bug-history.md, P9, with P2 and P6 where two forms meet).
 */

import type { RunEquivalence } from '../equivalences.ts';
import { instantiationSet } from '../spellings.ts';

export const runSets: readonly RunEquivalence[] = [
  instantiationSet({
    // `T | "a"` at `T = String`: the literal merges into `String`, its case still taken.
    name: 'edgeMergedLiteral',
    type: 'String',
    outcome: '"lit,other"',
    binders: '<T>',
    typeArguments: [['T', 'String']],
    notInferred: '"a" fills the literal member, leaving `T` open',
    head: ({ T }) => `(x: ${T} | "a") -> String`,
    body: () => ['match x:', '  case "a": "lit"', '  case _: "other"'],
    use: (f) => `${f}("a") + "," + ${f}("b")`,
  }),
  instantiationSet({
    // A type test the argument decides: `Int | T` at `T = Int` is `Int`.
    name: 'edgeDecidedTestInt',
    type: 'Bool',
    outcome: 'true',
    binders: '<T>',
    typeArguments: [['T', 'Int']],
    notInferred: 'an Int fills the `Int` member, leaving `T` open',
    head: ({ T }) => `(x: Int | ${T}) -> Bool`,
    body: () => ['x is Int'],
    use: (f) => `${f}(1)`,
  }),
  instantiationSet({
    // The same test at `T = String`, where the union stays one of two.
    name: 'edgeDecidedTestString',
    type: 'Bool',
    outcome: 'false',
    binders: '<T>',
    typeArguments: [['T', 'String']],
    head: ({ T }) => `(x: Int | ${T}) -> Bool`,
    body: () => ['x is Int'],
    use: (f) => `${f}("s")`,
  }),
  instantiationSet({
    // An or-pattern over members the argument fills.
    name: 'edgeOrPattern',
    type: 'Int',
    outcome: '21',
    binders: '<T>',
    typeArguments: [['T', 'Bool']],
    notInferred: 'an Int fills the `Int` member, leaving `T` open',
    head: ({ T }) => `(x: Int | String | ${T}) -> Int`,
    body: () => ['match x:', '  case Int | String: 1', '  case _: 10'],
    use: (f) => `${f}(1) + ${f}(true) + ${f}(false)`,
  }),
  instantiationSet({
    // Loop items typed by the argument.
    name: 'edgeLoopItems',
    type: 'Int',
    outcome: '9',
    binders: '<T: Stringable>',
    typeArguments: [['T', 'Int']],
    head: ({ T }) => `(xs: Array<${T}>) -> Int`,
    body: () => [
      'let best = 0',
      'for x in xs:',
      '  const n = String(x).length()',
      '  if n > best: best = n',
      'best',
    ],
    use: (f) => `${f}([12, 123456789, 5])`,
  }),
  instantiationSet({
    // Items rebuilt as a wider type: `Array<T>` given where `Array<T?>` stands.
    name: 'edgeWidenedItems',
    type: 'Int',
    outcome: '2',
    declarations: [
      'fn presentItems<T>(xs: Array<T?>) -> Int: xs.filter { it is not None }.length()',
    ],
    binders: '<T>',
    typeArguments: [['T', 'Int']],
    head: ({ T }) => `(xs: Array<${T}>) -> Int`,
    body: ({ T }) => [`presentItems<${T}>(xs)`],
    use: (f) => `${f}([1, 2])`,
  }),
  instantiationSet({
    // `==` at a struct argument.
    name: 'edgeEqualityStruct',
    type: 'String',
    outcome: '"true,false"',
    declarations: ['struct Spot { x: Int, y: Int }'],
    binders: '<T>',
    typeArguments: [['T', 'Spot']],
    head: ({ T }) => `(a: ${T}, b: ${T}) -> Bool`,
    body: () => ['a == b'],
    use: (f) =>
      `"" + ${f}(Spot{x: 1, y: 2}, Spot{x: 1, y: 2}) + "," + ${f}(Spot{x: 1, y: 2}, Spot{x: 2, y: 1})`,
  }),
  instantiationSet({
    // `==` at an optional argument, none against none and against a value.
    name: 'edgeEqualityOptional',
    type: 'String',
    outcome: '"true,false"',
    declarations: ['fn absent() -> Int?: none'],
    binders: '<T>',
    typeArguments: [['T', 'Int?']],
    head: ({ T }) => `(a: ${T}, b: ${T}) -> Bool`,
    body: () => ['a == b'],
    use: (f) => `"" + ${f}(absent(), absent()) + "," + ${f}(absent(), 3)`,
  }),
  instantiationSet({
    // A codec at the argument writes what the instance does.
    name: 'edgeCodec',
    type: 'String',
    outcome: '"[{\\"x\\":1,\\"y\\":null}]"',
    declarations: ["import * as json from '/std/json'", 'struct Mark { x: Int, y: Int? }'],
    binders: '<T: json.Encodable>',
    typeArguments: [['T', 'Mark']],
    head: ({ T }) => `(xs: Array<${T}>) -> String`,
    body: () => ['json.stringify(xs)'],
    use: (f) => `${f}([Mark{x: 1, y: none}])`,
  }),
  instantiationSet({
    // A generic struct's field default, filled where its literal leaves it out.
    name: 'edgeFieldDefault',
    type: 'Int',
    outcome: '8',
    declarations: ['struct Tray<T> { item: T, count: Int = 3 }'],
    binders: '<T>',
    typeArguments: [['T', 'Int']],
    head: ({ T }) => `(t: Tray<${T}>, extra: Int) -> Int`,
    body: () => ['t.count + extra'],
    use: (f) => `${f}(Tray{item: 1}, 5)`,
  }),
  instantiationSet({
    // A write through a shape: the subject's field changed on a copy, the rest kept.
    name: 'edgeShapeWrite',
    type: 'String',
    outcome: '"5:b"',
    declarations: ['struct Entry { n: Int, label: String }'],
    binders: '<S: { n: exactly Int }>',
    typeArguments: [['S', 'Entry']],
    head: ({ S }) => `(s: ${S}) -> ${S}`,
    body: () => ['let t = s', 't.n += 1', 't'],
    use: (f) => `{ const e = ${f}(Entry{n: 4, label: "b"}); String(e.n) + ":" + e.label }`,
  }),
  instantiationSet({
    // A key parameter reads its field at the field's own type, `S[K]` (§5.2).
    name: 'edgeKeyedRead',
    type: 'Int',
    outcome: '2',
    declarations: ['struct Dims { w: Int, h: Int }'],
    binders: '<S: {}, K in keyof(S)>',
    typeArguments: [
      ['S', 'Dims'],
      ['K', '"w"'],
    ],
    head: ({ S, K }) => `(s: ${S}, k: ${K}) -> ${S}[${K}]`,
    body: () => ['s[k]'],
    use: (f) => `${f}(Dims{w: 2, h: 3}, "w")`,
  }),
  instantiationSet({
    // A requirement called through the parameter at a union whose members meet it each (§8.2).
    name: 'edgeUnionWitness',
    type: 'String',
    outcome: '"i1,sab"',
    declarations: [
      'trait Described { fn described(self: Self) -> String }',
      'fn described(self: Int) -> String: `i${self}`',
      'fn described(self: String) -> String: `s${self}`',
    ],
    binders: '<T: Described>',
    typeArguments: [['T', 'Int | String']],
    notInferred: "an array literal's items agree on no type without one expected (§3.3, 5301)",
    head: ({ T }) => `(xs: Array<${T}>) -> String`,
    body: () => ['xs.map { it.described() }.join(",")'],
    use: (f) => `${f}([1, "ab"])`,
  }),
  instantiationSet({
    // A field loop at a declared struct.
    name: 'edgeFieldLoop',
    type: 'String',
    outcome: '"x=1;y=2"',
    declarations: ['struct Spot { x: Int, y: Int }'],
    binders: '<S: { [_]: Stringable }>',
    typeArguments: [['S', 'Spot']],
    head: ({ S }) => `(s: ${S}) -> String`,
    body: () => ['[for k, v in ...s: `${k}=${v}`].join(";")'],
    use: (f) => `${f}(Spot{x: 1, y: 2})`,
  }),
  instantiationSet({
    // A type `match` over a union argument distributes, member by member (§4.6).
    name: 'edgeMatchDistributes',
    type: 'String',
    outcome: '"s:a,b:true"',
    declarations: [
      'type Picked<T> = match T:',
      '  case Int: String',
      '  case _: Bool',
      'fn either(v: String | Bool) -> String: if v is String: `s:${v}` else: `b:${v}`',
    ],
    binders: '<T>',
    typeArguments: [['T', 'Int | Float']],
    notInferred: '1 fills `T` as Int alone, so `Picked<T>` refuses the Bool',
    head: ({ T }) =>
      `(x: ${T}, first: Picked<${T}>, second: Picked<${T}>) -> (Picked<${T}>, Picked<${T}>)`,
    body: () => ['(first, second)'],
    use: (f) => `{ const p = ${f}(1, "a", true); either(p.0) + "," + either(p.1) }`,
  }),
  instantiationSet({
    // A mapped type whose entries an optional wraps, filled from every field.
    name: 'edgeMappedOptional',
    type: 'Int',
    outcome: '5',
    declarations: ['struct Dims { w: Int, h: Int }'],
    binders: '<S: {}>',
    typeArguments: [['S', 'Dims']],
    head: ({ S }) => `(s: ${S}) -> { [F in keyof(${S})]: ${S}[F]? }`,
    body: () => ['struct{for k, v in ...s: [k]: v}'],
    use: (f) => `{ const l = ${f}(Dims{w: 2, h: 3}); (l.w ?? 0) + (l.h ?? 0) }`,
  }),
  instantiationSet({
    // A generic body at `Never`: an empty array of it, nothing in it ever read (§4.1).
    name: 'edgeAtNever',
    type: 'Int',
    outcome: '0',
    binders: '<T: Stringable>',
    typeArguments: [['T', 'Never']],
    head: ({ T }) => `(xs: Array<${T}>) -> Int`,
    body: () => ['xs.map { String(it) }.length()'],
    use: (f) => `{ const xs: Array<Never> = []; ${f}(xs) }`,
  }),
  instantiationSet({
    // A closure carrying a generic value out of its function, called at the instance.
    name: 'edgeClosure',
    type: 'String',
    outcome: '"k:k"',
    binders: '<T: Stringable>',
    typeArguments: [['T', 'String']],
    head: ({ T }) => `(x: ${T}) -> fn() -> String`,
    body: () => ['fn(): `${x}:${x}`'],
    use: (f) => `${f}("k")()`,
  }),
  instantiationSet({
    // A match over `T?` whose `case None` and `case _` cover it at every instance.
    name: 'edgeExhaustive',
    type: 'String',
    outcome: '"none,some"',
    declarations: ['fn noInt() -> Int?: none'],
    binders: '<T>',
    typeArguments: [['T', 'Int']],
    head: ({ T }) => `(x: ${T}?) -> String`,
    body: () => ['match x:', '  case None: "none"', '  case _: "some"'],
    use: (f) => `${f}(noInt()) + "," + ${f}(1)`,
  }),
  instantiationSet({
    // A tuple pattern parameter.
    name: 'edgeTuplePattern',
    type: '(String, Int)',
    outcome: '["b",1]',
    binders: '<A, B>',
    typeArguments: [
      ['A', 'Int'],
      ['B', 'String'],
    ],
    head: ({ A, B }) => `((a, b): (${A}, ${B})) -> (${B}, ${A})`,
    body: () => ['(b, a)'],
    use: (f) => `${f}((1, "b"))`,
  }),
  instantiationSet({
    // A parameter default naming the type parameter, filled at the instance.
    name: 'edgeGenericDefault',
    type: 'Int',
    outcome: '1',
    binders: '<T>',
    typeArguments: [['T', 'Int']],
    head: ({ T }) => `(first: ${T}, rest: Array<${T}> = []) -> Int`,
    body: () => ['rest.length() + 1'],
    use: (f) => `${f}(5)`,
  }),
];
