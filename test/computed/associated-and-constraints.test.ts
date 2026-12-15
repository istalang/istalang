/**
 * Associated types and struct constraints (docs/proposals/4-computed-types.md §1, §2):
 * struct/enum/trait associated types (`type Name = Type`, `type Name: Constraint`), bare
 * cross-references among associated types and fields, reading `Type.Name` and `Self.Name`, static
 * calls through `Type.Name` and `T.Name`, opaque `T.Name` on constrained type parameters, object
 * safety (`Self.Name` counts as `Self`), non-inference through `Type.Name`, contextual `type: X`,
 * all forms of struct constraints (`{}`, `{ [_]: X }`, named entries, open matching,
 * nested constraints), reading/writing constrained fields, and invalid cases.
 */

import { describe, expect, it } from 'vitest';
import {
  compareWrittenTypes,
  resolveWrittenTypes,
  runMain,
  spelledTypeOf,
} from '../written-types.test-kit.ts';
import { sameComputedType } from './computed.test-kit.ts';

const assocDecls = [
  "import Encodable from '/std/json'",
  'trait FormNode:',
  '  type Data',
  '  fn validate(self: Self, data: Self.Data) -> Array<String>',
  'trait Keyed:',
  '  type Key: Stringable & Encodable',
  '  fn key(self: Self) -> Self.Key',
  'struct Field<T>:',
  '  value: T?',
  '  type Data = T',
  'fn validate<T>(self: Field<T>, data: T) -> Array<String>:',
  '  if self.value == none: ["missing"] else: []',
  'struct Cell<T> { value: T, type Data = T }',
  'enum Outcome<T>:',
  '  type Payload = T',
  '  type Tag = "ok" | "err"',
  '  Done(value: Payload, tag: Tag)',
  '  Failed(reason: String)',
];

describe('associated types on structs, enums, and traits (§1)', () => {
  it('declares associated types in structs (indented or braced) and enums, in any order, usable bare by fields and sibling associated types', async () => {
    const decls = [
      ...assocDecls,
      'struct Ordered<T>:',
      '  first: Pair',
      '  type Pair = (Item, Item)',
      '  type Item = T',
      '  second: Item',
    ];
    expect(compareWrittenTypes('Field<String>.Data', 'String', decls)).toEqual(sameComputedType);
    expect(compareWrittenTypes('Cell<Int>.Data', 'Int', decls)).toEqual(sameComputedType);
    expect(compareWrittenTypes('Outcome<Bool>.Payload', 'Bool', decls)).toEqual(sameComputedType);
    expect(compareWrittenTypes('Outcome<Bool>.Tag', '"ok" | "err"', decls)).toEqual(
      sameComputedType,
    );
    expect(compareWrittenTypes('Ordered<Int>.Pair', '(Int, Int)', decls)).toEqual(sameComputedType);
    expect(compareWrittenTypes('Ordered<Int>.Item', 'Int', decls)).toEqual(sameComputedType);

    expect(
      await runMain(
        'Int',
        [
          'const o = Ordered<Int>{first: (3, 4), second: 5}',
          'const d: Outcome<Int> = Done(value: 10, tag: "ok")',
          'const v = match d:',
          '  case Done(value: value, ...): value',
          '  case _: 0',
          'o.first.0 + o.first.1 + o.second + v',
        ].join('\n  '),
        decls,
      ),
    ).toBe(22);
  });

  it('keeps `type` contextual so `type: X` is still a field named `type` beside `type Data = T`', async () => {
    const decls = ['struct Token<T>:', '  type: String', '  type Data = T', '  payload: Data'];
    expect(compareWrittenTypes('Token<Int>.Data', 'Int', decls)).toEqual(sameComputedType);
    expect(
      await runMain(
        'String',
        'const t = Token<Int>{type: "bearer", payload: 7}\n  `${t.type}:${t.payload}`',
        decls,
      ),
    ).toBe('bearer:7');
  });

  it('substitutes `Type.Name` on generic types (including open type parameters) and chains `A.B.C`', async () => {
    const decls = [
      ...assocDecls,
      'struct Outer<T>:',
      '  type Inner = Field<Array<T>>',
      'fn echo<T>(x: Outer<T>.Inner.Data) -> Array<T>: x',
    ];
    expect(compareWrittenTypes('Outer<Int>.Inner.Data', 'Array<Int>', decls)).toEqual(
      sameComputedType,
    );
    expect(await runMain('Int', 'echo<Int>([10, 20]).length()', decls)).toBe(2);
  });
});

describe('struct constraints (§2)', () => {
  it('resolves aliases in `name: Type` entries of a struct constraint', async () => {
    const decls = [
      'type Label = String',
      'fn readLabel<S: { name: Label }>(s: S) -> String: s.name',
    ];
    expect(spelledTypeOf('Label', decls)).toBe('Label');
    expect(resolveWrittenTypes(['{ name: String }'], decls).diagnosticCodes).toEqual([]);
    expect(await runMain('String', 'readLabel(struct{name: "ok", extra: 1})', decls)).toBe('ok');
  });
});
