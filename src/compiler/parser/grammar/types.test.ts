/**
 * Type grammar: every type form, trailing commas and line breaks inside brackets, `&T` only in a
 * parameter's type, the levels `|`, `&` and `-` bind at, and the call-like and bare `any` and
 * `keyof`. A malformed type's diagnostic is a conformance test (test/conformance/04-types/).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SyntaxNode } from '../../syntax/tree/index.ts';
import { fieldChildrenOf } from '../../syntax/tree/traversal.ts';
import type { TypeNode } from '../../syntax/types/index.ts';
import {
  condition,
  dumpClean,
  dumpOf,
  fieldEntry,
  int,
  named,
  parseAs,
  part,
  typeBinder,
} from '../parse.test-kit.ts';
import { printType, typeShapeOf, typeTree } from './type-precedence.test-kit.ts';

describe('type forms', () => {
  it.each([
    ['Int', int],
    ['Self', named('Self')],
    ['Pair<A, B>', `(NamedType [Pair] [${named('A')} ${named('B')}])`],
    ['Map<K, V,>', `(NamedType [Map] [${named('K')} ${named('V')}])`],
    ['time.Duration', '(NamedType [time Duration] [])'],
    ['Array<Array<Int>>', `(NamedType [Array] [(NamedType [Array] [${int}])])`],
    ['T?', `(OptionalType ${named('T')})`],
    ['T??', `(OptionalType (OptionalType ${named('T')}))`],
    ['Future<Unit>?', `(OptionalType (NamedType [Future] [${named('Unit')}]))`],
    ['(A, B)', `(TupleType [${named('A')} ${named('B')}])`],
    ['(A,)', `(TupleType [${named('A')}])`],
    ['()', '(TupleType [])'],
    ['(A)', `(ParenthesizedType ${named('A')})`],
    ['fn(A, B) -> R', `(FunctionType [${named('A')} ${named('B')}] ${named('R')})`],
    ['async fn(A) -> R', `(FunctionType async [${named('A')}] ${named('R')})`],
    ['async fn(async fn(E))', `(FunctionType async [(FunctionType async [${named('E')}] _)] _)`],
    ['fn() -> Int?', `(FunctionType [] (OptionalType ${int}))`],
    ['(fn() -> Int)?', `(OptionalType (ParenthesizedType (FunctionType [] ${int})))`],
    ['fn(&Array<Int>)', `(FunctionType [(ReferenceType (NamedType [Array] [${int}]))] _)`],
  ])('parses %s', (text, tree) => {
    expect(dumpClean('type', text)).toBe(tree);
  });
});

describe('union types', () => {
  const [a, b, c] = [named('A'), named('B'), named('C')];

  it.each([
    ['A | B', `(UnionType [${a} ${b}])`],
    ['A | B | C', `(UnionType [${a} ${b} ${c}])`],
    ['A | B?', `(UnionType [${a} (OptionalType ${b})])`],
    ['A? | B', `(UnionType [(OptionalType ${a}) ${b}])`],
    ['(A | B)?', `(OptionalType (ParenthesizedType (UnionType [${a} ${b}])))`],
    ['A | (B | C)', `(UnionType [${a} (ParenthesizedType (UnionType [${b} ${c}]))])`],
    ['Array<A | B>', `(NamedType [Array] [(UnionType [${a} ${b}])])`],
    ['(A | B, C)', `(TupleType [(UnionType [${a} ${b}]) ${c}])`],
  ])('reads %s, `|` binding looser than `?` and type arguments', (text, tree) => {
    expect(dumpClean('type', text)).toBe(tree);
  });

  it.each([
    ['fn() -> A | B', `(FunctionType [] (UnionType [${a} ${b}]))`],
    ['(fn() -> A) | B', `(UnionType [(ParenthesizedType (FunctionType [] ${a})) ${b}])`],
    ['fn(A | B) -> C', `(FunctionType [(UnionType [${a} ${b}])] ${c})`],
    ['any(A & B) | C', `(UnionType [(AnyType call [${a} ${b}]) ${c}])`],
    ['any(A) | B', `(UnionType [(AnyType call [${a}]) ${b}])`],
  ])("reads %s, `|` binding tighter than a function type's `->` (§1)", (text, tree) => {
    expect(dumpClean('type', text)).toBe(tree);
  });

  it('parses unions, meets, differences, literal types, optionals, function types, keys and type arguments, written with the fewest parentheses, back to the tree they were written from', () => {
    fc.assert(
      fc.property(typeTree, (tree) => {
        const parsed = parseAs('type', printType(tree));
        expect({
          shape: typeShapeOf(parsed.node as TypeNode),
          problems: [...parsed.diagnostics.map(({ message }) => message), parsed.rest],
        }).toEqual({ shape: tree, problems: [0] });
      }),
      { numRuns: 500 },
    );
  });
});

describe('meets and differences (§4.2)', () => {
  const [a, b, c] = [named('A'), named('B'), named('C')];

  it.each([
    ['A & B', `(MeetType [${a} ${b}])`],
    ['A & B & C', `(MeetType [${a} ${b} ${c}])`],
    ['A - B', `(DifferenceType ${a} ${b})`],
    ['A - B - C', `(DifferenceType (DifferenceType ${a} ${b}) ${c})`],
    ['A | B & C', `(UnionType [${a} (MeetType [${b} ${c}])])`],
    ['A & B - C', `(MeetType [${a} (DifferenceType ${b} ${c})])`],
    ['A | B & C - D', `(UnionType [${a} (MeetType [${b} (DifferenceType ${c} ${named('D')})])])`],
    ['A - (B - C)', `(DifferenceType ${a} (ParenthesizedType (DifferenceType ${b} ${c})))`],
    ['Int - 0?', `(DifferenceType ${int} (OptionalType (LiteralType 0)))`],
    ['Int - -1', `(DifferenceType ${int} (LiteralType (Unary - 1)))`],
    ['-1 - A', `(DifferenceType (LiteralType (Unary - 1)) ${a})`],
    ['fn() -> A - B', `(FunctionType [] (DifferenceType ${a} ${b}))`],
    ['(A - B)?', `(OptionalType (ParenthesizedType (DifferenceType ${a} ${b})))`],
    ['Array<A & B>', `(NamedType [Array] [(MeetType [${a} ${b}])])`],
  ])('reads %s', (text, tree) => {
    expect(dumpClean('type', text)).toBe(tree);
  });

  it.each([
    ['(\n  A\n    - B\n)', `(ParenthesizedType (DifferenceType ${a} ${b}))`],
    ['(\n  A\n  -1\n)', `(TupleType [${a} (LiteralType (Unary - 1))])`],
    ['(\n  A\n    & B\n)', `(ParenthesizedType (MeetType [${a} ${b}]))`],
  ])(
    "reads %j: a `-` glued to an integer starting a list's line starts an item (§2.1)",
    (text, tree) => {
      expect(dumpClean('type', text)).toBe(tree);
    },
  );
});

describe('call-like `any(…)` and `keyof(…)` (§4.2)', () => {
  const [x, y, s] = [named('X'), named('Y'), named('S')];

  it.each([
    ['any(X)', `(AnyType call [${x}])`],
    ['any(X & Y)', `(AnyType call [${x} ${y}])`],
    ['any(X)?', `(OptionalType (AnyType call [${x}]))`],
    ['any(X) & any(Y)', `(MeetType [(AnyType call [${x}]) (AnyType call [${y}])])`],
    ['any(X) - Int', `(DifferenceType (AnyType call [${x}]) ${int})`],
    ['keyof(S)', `(KeyofType call ${s})`],
    ['keyof((S, Y))', `(KeyofType call (TupleType [${s} ${y}]))`],
    ['keyof(S)[K]', `(IndexedType (KeyofType call ${s}) ${named('K')})`],
    ['keyof(S) - "a"', `(DifferenceType (KeyofType call ${s}) (LiteralType "a"))`],
  ])('reads %s', (text, tree) => {
    expect(dumpClean('type', text)).toBe(tree);
  });
});

describe('a list of traits joined by `&`, after `extends` and inside `any(…)` alike (§8.1, §8.3)', () => {
  const [a, b] = [named('A'), named('B')];
  const inferring = (bound: string) =>
    `(InferType ${typeBinder('T', condition(part('extends', bound)))})`;

  const grouped = `(ParenthesizedType (MeetType [${a} (ParenthesizedType (UnionType [${b} ${a}]))]))`;

  it.each([
    ['any(A & B)', `(AnyType call [${a} ${b}])`],
    ['infer T extends A & B', inferring(`(MeetType [${a} ${b}])`)],
    ['any((A & (B | A)))', `(AnyType call [${grouped}])`],
    ['infer T extends (A & (B | A))', inferring(grouped)],
  ])('reads %s, each constraint as written', (text, tree) => {
    expect(dumpClean('type', text)).toBe(tree);
  });
});

describe('bare `any` and `keyof` (§4.2)', () => {
  const [x, y, s, t] = [named('X'), named('Y'), named('S'), named('T')];

  it.each([
    ['any X', `(AnyType bare [${x}])`],
    ['any X & Y?', `(OptionalType (AnyType bare [${x} ${y}]))`],
    ['any X & T - Int', `(DifferenceType (AnyType bare [${x} ${t}]) ${int})`],
    [
      'any X & (S | T)',
      `(MeetType [(AnyType bare [${x}]) (ParenthesizedType (UnionType [${s} ${t}]))])`,
    ],
    ['any X & any(Y)', `(MeetType [(AnyType bare [${x}]) (AnyType call [${y}])])`],
    ['any X | Y', `(UnionType [(AnyType bare [${x}]) ${y}])`],
    ['any X & T[K]', `(AnyType bare [${x} (IndexedType ${t} ${named('K')})])`],
    ['any X & T[K]?', `(OptionalType (AnyType bare [${x} (IndexedType ${t} ${named('K')})]))`],
    ['any X[K]', `(AnyType bare [(IndexedType ${x} ${named('K')})])`],
    ['any X & Box<T>.Data', `(AnyType bare [${x} (MemberType (NamedType [Box] [${t}]) Data)])`],
    ['any', named('any')],
    ['keyof S', `(KeyofType bare ${s})`],
    ['keyof S[K]', `(KeyofType bare (IndexedType ${s} ${named('K')}))`],
    ['keyof S?', `(KeyofType bare (OptionalType ${s}))`],
    ['keyof S | T', `(UnionType [(KeyofType bare ${s}) ${t}])`],
    ['keyof S - "a"', `(DifferenceType (KeyofType bare ${s}) (LiteralType "a"))`],
  ])('reads %s', (text, tree) => {
    expect(dumpClean('type', text)).toBe(tree);
  });
});

describe('literal types', () => {
  it.each([
    ['"draft"', '(LiteralType "draft")'],
    ['42', '(LiteralType 42)'],
    ['-1', '(LiteralType (Unary - 1))'],
    ['true', '(LiteralType true)'],
    ['false', '(LiteralType false)'],
    [
      '"draft" | "sent" | -1',
      '(UnionType [(LiteralType "draft") (LiteralType "sent") (LiteralType (Unary - 1))])',
    ],
    ['Entry<S, "region">', `(NamedType [Entry] [${named('S')} (LiteralType "region")])`],
    ['"a"?', '(OptionalType (LiteralType "a"))'],
  ])('reads %s', (text, tree) => {
    expect(dumpClean('type', text)).toBe(tree);
  });
});

describe('anonymous struct types', () => {
  const skuQty = `(Fields [${fieldEntry('sku', named('String'))} ${fieldEntry('qty', int)}])`;

  it.each([
    '{ sku: String, qty: Int }',
    '{ sku: String, qty: Int, }',
    '{\n  sku: String\n  qty: Int\n}',
    '{\n  sku: String,\n\n  qty: Int\n}',
  ])('parses %j, separated by semicolons or line breaks (§2.1)', (text) => {
    expect(dumpClean('type', text)).toBe(skuQty);
  });

  it('parses `struct { … }` as the same fields, `struct` recorded as written', () => {
    expect(dumpClean('type', 'struct { sku: String, qty: Int }')).toBe(
      skuQty.replace('(Fields ', '(Fields isStruct '),
    );
  });

  it('parses an empty struct and one nested in type arguments', () => {
    expect(dumpClean('type', '{}')).toBe('(Fields [])');
    expect(dumpClean('type', 'Array<{ sku: String, qty: Int }>')).toBe(
      `(NamedType [Array] [${skuQty}])`,
    );
  });
});

describe('references (§7.3)', () => {
  it("allows '&T' as a parameter's type", () => {
    expect(dumpClean('parameterType', '&Stack<T>')).toBe(
      `(ReferenceType (NamedType [Stack] [${named('T')}]))`,
    );
  });
});

describe('a qualified type still being written', () => {
  it('ends its path in a missing name after the dot', () => {
    expect(dumpOf(parseAs('type', 'time.'))).toBe('(NamedType [time <missing name>] [])');
  });
});

describe('rest parameters', () => {
  it.each([
    [
      'fn(Int, ...Array<String>) -> R',
      `(FunctionType [${int} (RestType (NamedType [Array] [${named('String')}]))] ${named('R')})`,
    ],
    ['fn(...A) -> R', `(FunctionType [(RestType ${named('A')})] ${named('R')})`],
    [
      'Map<K, Array<Array<Int>>>',
      `(NamedType [Map] [${named('K')} (NamedType [Array] [(NamedType [Array] [${int}])])])`,
    ],
  ])('parses %s', (text, tree) => {
    expect(dumpClean('type', text)).toBe(tree);
  });
});

describe('a pack variable, `...infer A` (§4.6, §8.1)', () => {
  /** Whether each `infer` under `node` binds a pack, in written order. */
  const packsUnder = (node: SyntaxNode): readonly boolean[] => [
    ...(node.kind === 'InferType' ? [node.parameter.isPack] : []),
    ...fieldChildrenOf(node).flatMap(packsUnder),
  ];

  it.each([
    ['Fn<...infer A, infer R>', [true, false]],
    ['fn(Int, ...infer A) -> infer R', [true, false]],
    ['fn(...A) -> infer R', [false]],
    ['Box<infer A>', [false]],
  ])('reads %s', (text, packs) => {
    const { node, diagnostics } = parseAs('type', text);
    expect(diagnostics).toEqual([]);
    expect(packsUnder(node as SyntaxNode)).toEqual(packs);
  });
});
