/**
 * A JSON format's writer gives the text zod's encoding does, and refuses the shapes zod refuses.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { integer, value } from '../values/on-disk.ts';
import { valueArbitrary } from '../values/values.test-kit.ts';
import { encodeJson } from './codec.ts';
import { defineFormat, FormatError } from './format.ts';
import { jsonWriterOf } from './json-writer.ts';

const shape = z.strictObject({
  kind: z.literal('entry'),
  b: z.union([z.strictObject({ call: value }), z.strictObject({ wait: z.int() })]),
  a: z.array(z.tuple([z.string(), integer.nullable()])),
  named: z.record(z.string(), z.enum(['one', 'two'])),
  left: z.boolean().optional(),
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
    ['another literal', { kind: 'other' }],
    ['a missing key', { a: undefined }],
    ['an undeclared key', { more: 1 }],
    ['a fraction for a whole number', { b: { wait: 1.5 } }],
    ['no branch of a union', { b: {} }],
    ['a short tuple', { a: [['x']] }],
    ['no choice of an enum', { named: { z: 'three' } }],
    ['another type', { left: 'yes' }],
  ])('refuses %s, as zod does, saying where', (_, wrong) => {
    const format = defineFormat('test', 1, shape);
    expect(() => format.write({ ...shaped, ...wrong } as Shaped)).toThrow(FormatError);
  });
});
