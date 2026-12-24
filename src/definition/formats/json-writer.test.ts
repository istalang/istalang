/**
 * A JSON format's writer gives the text zod's encoding does, and refuses the shapes zod refuses.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { indexSchema } from '../table-ids.ts';
import { integer, value } from '../values/on-disk.ts';
import { valueArbitrary } from '../values/values.test-kit.ts';
import { contentHashText } from './binary-format.ts';
import { encodeJson } from './codec.ts';
import { defineFormat, FormatError } from './format.ts';
import { jsonWriterOf } from './json-writer.ts';

const shape = z.strictObject({
  kind: z.literal('entry'),
  b: z.union([z.strictObject({ call: value }), z.strictObject({ wait: z.int() })]),
  a: z.array(z.tuple([z.string(), integer.nullable()])),
  named: z.record(z.string(), z.enum(['one', 'two'])),
  left: z.boolean().optional(),
  at: indexSchema().optional(),
  hash: contentHashText.optional(),
});

type Shaped = z.output<typeof shape>;

const shaped: Shaped = {
  kind: 'entry',
  b: { wait: 3 },
  a: [
    ['x', 2n ** 80n],
    ['y', null],
  ],
  named: { z: 'one', 10: 'two', 2: 'one' },
  left: undefined,
};

describe('a JSON writer', () => {
  it("writes any value as zod's encoding of it", () => {
    fc.assert(
      fc.property(valueArbitrary({ typed: true, handles: [3] }), (each) => {
        expect(jsonWriterOf(value)(each)).toBe(encodeJson(z.encode(value, each)));
      }),
    );
  });

  it.each([shaped, { ...shaped, b: { call: 1.5 }, left: true }])(
    'writes every kind of part, a union told apart by its own fields included',
    (each) => {
      expect(jsonWriterOf(shape)(each)).toBe(encodeJson(z.encode(shape, each)));
    },
  );

  it.each([
    ['another literal', { kind: 'other' }, 'kind'],
    ['a missing key', { a: undefined }, 'a'],
    ['an undeclared key', { more: 1 }, 'more'],
    ['an undeclared key an object inherits', { toString: 1 }, 'toString'],
    ['a fraction for a whole number', { b: { wait: 1.5 } }, 'b'],
    ['a number out of range', { at: -1 }, 'at'],
    ['a text of another pattern', { hash: 'x' }, 'hash'],
    ['no branch of a union', { b: {} }, 'b'],
    ['a short tuple', { a: [['x']] }, 'a[0]'],
    // biome-ignore lint/suspicious/noSparseArray: the hole is what is refused.
    ['a hole in an array', { a: [['x', 1n], , ['y', 2n]] }, 'a[1]'],
    ['no choice of an enum', { named: { z: 'three' } }, 'named.z'],
    ['another type', { left: 'yes' }, 'left'],
  ])('refuses %s, as zod does, saying where', (_, wrong, where) => {
    const format = defineFormat('test', 1, shape);
    const write = () => format.write({ ...shaped, ...wrong } as Shaped);
    expect(write).toThrow(FormatError);
    expect(write).toThrow(where);
  });

  it('writes nothing its reader refuses, a stored value out of range included', () => {
    const format = defineFormat('test', 1, value);
    expect(() => format.write({ kind: 'struct', type: -1, fields: [] })).toThrow(FormatError);
  });

  it('refuses a schema of a kind it has no writer for, whichever value is written', () => {
    const format = defineFormat('test', 1, z.strictObject({ a: z.date().optional() }));
    expect(() => format.write({})).toThrow('no JSON writer');
    expect(() => format.write({})).toThrow('no JSON writer');
  });
});
