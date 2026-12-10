/**
 * A Definition's persisted form: avsc bytes that read back as the Definition written, one Definition
 * always giving the same bytes and hash, and a refusal for what isn't its bytes or doesn't fit them.
 */

import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { compiledEncoded } from '../compiler/compile.test-kit.ts';
import { encodeDefinition, readDefinition } from './definition.ts';
import { FormatError } from './formats/format.ts';
import { orSlot } from './tables/dictionaries.ts';
import { tables } from './tables/index.ts';

const {
  definition: compiled,
  bytes,
  hash,
} = compiledEncoded(
  [
    'fn scaled(by: Float) -> Float: by * -0.0 + 1.5',
    'live async fn main() -> Int: 9223372036854775807',
  ].join('\n'),
);

const negativeIndex = /function -1 is outside the table/u;

describe('a Definition persisted', () => {
  it('reads back as the Definition written, keyed by the same hash', () => {
    const read = readDefinition(bytes);
    expect(read.definition).toStrictEqual(compiled);
    expect(read.hash).toBe(hash);
    expect(encodeDefinition(read.definition).bytes).toEqual(bytes);
  });

  it('reads back an `any` over a struct type, its traits keyed by their fields', () => {
    const converted = compiledEncoded(
      [
        'struct Point { x: Int, y: Int }',
        'struct Point3 { x: Int, y: Int, z: Int }',
        'fn first(p: any(Point)) -> Int: p.x',
        'live async fn main() -> Int: first(Point3{x: 1, y: 2, z: 3})',
      ].join('\n'),
    );
    const read = readDefinition(converted.bytes);
    expect(read.definition).toStrictEqual(converted.definition);
    expect(read.hash).toBe(converted.hash);
    expect(read.definition.types.map(({ name }) => name)).toContain('any{{ x }<Int>&{ y }<Int>}');
  });

  it('gives the same bytes and hash every time it is written', () => {
    const again = encodeDefinition(compiled);
    expect(again.bytes).toEqual(bytes);
    expect(again.hash).toBe(hash);
  });

  it('refuses bytes that are not a Definition, or break its rules', () => {
    expect(() => readDefinition(new Uint8Array([1, 2, 3]))).toThrow(FormatError);
    expect(() => readDefinition(bytes.subarray(0, bytes.length - 1))).toThrow(FormatError);
    const outside = encodeDefinition({
      ...compiled,
      starts: compiled.starts.map((start) => ({ ...start, function: -1 })),
    });
    expect(() => readDefinition(outside.bytes)).toThrow(negativeIndex);
  });

  it('holds no instance naming an entry and a dictionary at once, which could disagree', () => {
    const both = { function: 0, dictionary: 0 };
    for (const named of [both, { kind: 'entry', ...both }, { kind: 'instance', ...both }]) {
      expect(
        tables.shape.starts.safeParse([{ key: 'f()', function: 0, encode: named }]).success,
      ).toBe(false);
    }
  });

  it('refuses, as its schema is made, an operand whose fixed form is tagged as a slot read', () => {
    expect(() => orSlot(z.strictObject({ kind: z.literal('slot') }))).toThrow(TypeError);
  });
});
