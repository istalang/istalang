/** A union's branches, through the forms derived of them: what each takes is what comes back. */

import { expect, it } from 'vitest';
import { z } from 'zod';
import { avroCodecOf } from './avro/index.ts';
import { defineFormat } from './format.ts';

const spelled = z.codec(z.string(), z.union([z.bigint(), z.boolean()]), {
  decode: (text) => (text === 'true' || text === 'false' ? text === 'true' : BigInt(text)),
  encode: String,
});

it.each([true, false, 5n, null])('keeps %s of a union behind a codec, in every format', (each) => {
  const schema = z.union([spelled, z.null()]);
  const avro = avroCodecOf(schema);
  expect(avro.read(avro.write(each))).toBe(each);
  const json = defineFormat('test', 1, schema);
  expect(json.read(json.write(each))).toBe(each);
});
