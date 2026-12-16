/**
 * Values on disk: the codecs between a value in memory and its persisted JSON.
 *
 * In memory an `Int` is a bigint and a `Float` is a number (docs/arch/architecture.md), so the
 * decoded shapes carry no tags for them. JSON can't tell 2 from 2.0, so on disk a float is tagged
 * `{kind: 'float'}` while an integer stays a plain JSON integer: integers are far more common in
 * workflow state. A tagged float also carries what JSON numbers can't (NaN, ±Infinity, -0).
 */

import { z } from 'zod';
import { avroForms } from '../formats/avro/forms.ts';
import { exactIntegers } from '../formats/codec.ts';
import { variantIndex } from '../operands.ts';
import { namedDictionaryId, namedFunctionId, objectId, typeId } from '../table-ids.ts';
import { type SpecialFloat, specialFloats, type Value, type ValueOnDisk } from './values.ts';

/** A language `Int`: any JSON integer on disk, a bigint in memory. */
export const integer = z.codec(z.union([z.int(), z.bigint()]), z.bigint(), {
  decode: (onDisk) => BigInt(onDisk),
  encode: (inMemory) => inMemory,
});

/**
 * A large whole float, such as 2 ** 60, prints as integer digits, which the codec reads back as a
 * bigint. Those digits are the double's own shortest form, so converting back is exact.
 *
 * zod doesn't always run the in-memory check before `encode`: inside a discriminated union it
 * reached `encode` with an object. So `encode` passes anything that isn't a number through
 * unchanged, and the on-disk schema rejects it, which lets the union try its next branch.
 */
const float = z.codec(
  z.strictObject({
    kind: z.literal('float'),
    value: z.union([z.number(), z.bigint(), z.enum(specialFloats)]),
  }),
  z
    .custom<number>((inMemory) => typeof inMemory === 'number', 'Expected a float')
    .register(avroForms, { avro: 'double' }),
  {
    decode: (onDisk) => Number(onDisk.value),
    encode: (inMemory: unknown) => ({
      kind: 'float' as const,
      value: typeof inMemory === 'number' ? floatOnDisk(inMemory) : (inMemory as number),
    }),
  },
);

const tuple = z.strictObject({
  kind: z.literal('tuple'),
  get elements() {
    return z.array(value);
  },
});

/** A struct value; `fields` follow the declaration order of its type. */
const struct = z.strictObject({
  kind: z.literal('struct'),
  type: typeId,
  get fields() {
    return z.array(value);
  },
});

/** An enum value: its variant's index in the type, and that variant's fields. */
const variant = z.strictObject({
  kind: z.literal('variant'),
  type: typeId,
  variant: variantIndex,
  get fields() {
    return z.array(value);
  },
});

const array = z.strictObject({
  kind: z.literal('array'),
  get elements() {
    return z.array(value);
  },
});

/** Entries in the map's own order, which the runtime keeps so a restore iterates the same way. */
const map = z.strictObject({
  kind: z.literal('map'),
  get entries() {
    return z.array(z.tuple([value, value]));
  },
});

/**
 * A function value: its code, plus the captured values the closure carries (spec §6.4), and the
 * dictionary of its instance where its entry is shared (../tables/dictionaries.ts): the closure is a
 * call's layout, so the entry it runs is kept beside the dictionary, which names it too, and a call
 * needs no table to find it; validation holds the two to agree, and ../references.ts renames both.
 */
export const closure = z.strictObject({
  kind: z.literal('closure'),
  function: namedFunctionId,
  get captures() {
    return z.array(value);
  },
  dictionary: namedDictionaryId.optional(),
});

/**
 * What a value of an extern type keeps of the runtime or the host that made it: plain JSON, every
 * integer a bigint, which the canonical codec writes exactly (`samePayload`); read back with every
 * whole number a bigint again (`exactIntegers`).
 */
export const externPayload = z.codec(z.unknown(), z.unknown(), {
  decode: exactIntegers,
  encode: (inMemory) => inMemory,
});

/** A value of an extern type the runtime or host implements. */
const external = z.strictObject({
  kind: z.literal('extern'),
  type: typeId,
  payload: externPayload,
});

/** A reference to a heap object of the running instance. */
const handle = z.strictObject({
  kind: z.literal('handle'),
  object: objectId,
});

/** The one value of a literal type (§4.3): a `Bool`, `String`, `Int` or `Float`, never `none`. */
export const literalValue = z.union([z.boolean(), z.string(), integer, float]);

/**
 * Written out as a type because a recursive schema's inferred type would be spelled out again at
 * every use, which makes declarations too large to emit; the annotation keeps the schema checked
 * against it.
 */
export const value: z.ZodType<Value, ValueOnDisk> = z.union([
  z.null(),
  z.boolean(),
  z.string(),
  integer,
  float,
  tuple,
  struct,
  variant,
  array,
  map,
  closure,
  external,
  handle,
]);

function floatOnDisk(number: number): number | SpecialFloat {
  if (Object.is(number, -0)) {
    return '-0';
  }
  return Number.isFinite(number) ? number : (String(number) as SpecialFloat);
}
