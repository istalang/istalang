/**
 * Mapped struct types (§5.2) the checker makes identical to a hand-written shape:
 * `{ [F in keyof(S)]: T }` and `{ [K in "a" | "b"]: T }`, named entries before and after the mapped
 * entry and skipping the keys they name, the key as a literal type and `S[F]` as the field's type
 * inside `T`. What they convert, encode and refuse is a conformance test
 * (test/conformance/05-declarations/02-structs/).
 */

import { describe, expect, it } from 'vitest';
import { compareWrittenTypes } from '../written-types.test-kit.ts';
import { sameComputedType } from './computed.test-kit.ts';

const schemaDecls = [
  'trait FormNode:',
  '  type Data',
  '  fn validate(self: Self, data: Self.Data) -> Array<String>',
  'struct Field<T>:',
  '  value: T?',
  '  type Data = T',
  'fn validate<T>(self: Field<T>, data: T) -> Array<String>: []',
  'struct Repeat<Row: FormNode>:',
  '  row: Row',
  '  type Data = Array<Row.Data>',
  'fn validate<R: FormNode>(self: Repeat<R>, data: Array<R.Data>) -> Array<String>: []',
  'struct Group<S: { [_]: FormNode }>:',
  '  fields: S',
  '  type Data = { [F in keyof(S)]: S[F].Data }',
  'fn validate<S: { [_]: FormNode }>(self: Group<S>, data: Group<S>.Data) -> Array<String>: []',
  'struct OrderForm:',
  '  country: Field<String>',
  '  items: Repeat<Group<{ sku: Field<String>, qty: Field<Int> }>>',
];

describe('mapped struct types (§3)', () => {
  it('maps over `keyof(S)` and literal unions, producing a shape equal to hand-written `{ … }` in any field order', () => {
    expect(
      compareWrittenTypes(
        'Group<OrderForm>.Data',
        '{ items: Array<{ qty: Int, sku: String }>, country: String }',
        schemaDecls,
      ),
    ).toEqual(sameComputedType);

    expect(
      compareWrittenTypes('{ [K in "retries" | "region"]: Int }', '{ region: Int, retries: Int }'),
    ).toEqual(sameComputedType);

    expect(compareWrittenTypes('{ [K in "only"]: Bool }', '{ only: Bool }')).toEqual(
      sameComputedType,
    );

    expect(compareWrittenTypes('{ [K in Never]: Int }', '{}')).toEqual(sameComputedType);
  });

  it('allows named entries before and after the mapped entry, skipping keys already named in the braces', () => {
    const decls = [
      ...schemaDecls,
      'struct WithTitle { title: String, count: Field<Int>, active: Field<Bool> }',
      // `title` in WithTitle is a plain String (not a FormNode), but naming `title: String` in the
      // braces skips `title` in `[F in keyof(S)]: S[F].Data`!
      'type MappedWithTitle<S: { title: String, [_]: FormNode }> = {',
      '  id: Int,',
      '  [F in keyof(S)]: S[F].Data,',
      '  title: String',
      '}',
    ];
    expect(
      compareWrittenTypes(
        'MappedWithTitle<WithTitle>',
        '{ id: Int, title: String, count: Int, active: Bool }',
        decls,
      ),
    ).toEqual(sameComputedType);
  });

  it('provides `K` as the field’s literal type and `S[F]` as the field’s type inside `T`', () => {
    const decls = [
      'struct Settings { retries: Int, region: String }',
      'type Tagged<S: {}> = { [F in keyof(S)]: (F, S[F]) }',
    ];
    expect(
      compareWrittenTypes(
        'Tagged<Settings>',
        '{ region: ("region", String), retries: ("retries", Int) }',
        decls,
      ),
    ).toEqual(sameComputedType);
  });
});
