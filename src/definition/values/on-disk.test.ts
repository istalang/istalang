/** A value's JSON on disk (on-disk.ts): it reads back as the value written, its payloads included. */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { decodeJson, encodeJson } from '../formats/codec.ts';
import { value } from './on-disk.ts';
import { valueArbitrary } from './values.test-kit.ts';

const readBack = (written: unknown): unknown =>
  z.decode(value, decodeJson(encodeJson(z.encode(value, written as never))) as never);

describe('a value on disk', () => {
  it('reads back as the value written', () => {
    fc.assert(
      fc.property(valueArbitrary({ typed: true }), (written) => {
        expect(readBack(written)).toStrictEqual(written);
      }),
    );
  });

  it("reads back an extern payload's safe integers as the bigints written", () => {
    const written = { kind: 'extern', type: 0, payload: { n: 7n, parts: [1n, 2.5] } };
    expect(readBack(written)).toStrictEqual(written);
  });
});
