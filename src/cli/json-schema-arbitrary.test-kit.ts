/**
 * Values a program interface's JSON Schema of what is read admits (definition/formats/interface.ts),
 * generated, for property tests holding a schema to the codecs it describes, and whether a value
 * meets a schema (`validator`). It reads the keywords
 * the toolchain's read schemas use (compiler
 * lowering/synthesized/boundary/program-interface/json-schemas.ts), and fails on any other, so a new
 * keyword there is generated here too.
 *
 * Rejected, checked 2026-12-15: `zod-fast-check` over `z.fromJSONSchema` (zod 3 only, last released
 * 2023), `json-schema-fast-check` (last released 2022), and `json-schema-faker` (maintained, but a
 * random generator of its own: values it makes don't shrink, and it adds a dependency for this kit's
 * few keywords).
 */

import fc from 'fast-check';
import { z } from 'zod';
import type { JsonValue, ProgramInterface } from '../definition/formats/interface.ts';

type Schema = Readonly<Record<string, unknown>>;

/** The values the read schema `schema` admits, its `$ref`s resolved in `types`, read's too. */
export function admitted(
  schema: JsonValue,
  types: Readonly<Record<string, JsonValue>>,
  depth = 3,
): fc.Arbitrary<unknown> {
  const own = schema as Schema;
  if (typeof own.$ref === 'string') {
    const name = decodeURIComponent(own.$ref.replace('#/$defs/', ''))
      .replaceAll('~1', '/')
      .replaceAll('~0', '~');
    const target = types[name];
    if (target === undefined) {
      throw new Error(`No type ${name} for ${own.$ref}.`);
    }
    // A type holding itself does so through an array or a map, which is empty once depth runs out.
    return admitted(target, types, Math.max(0, depth - 1));
  }
  if ('const' in own) {
    return fc.constant(own.const);
  }
  if (Array.isArray(own.enum)) {
    return fc.constantFrom(...(own.enum as unknown[]));
  }
  for (const choice of ['anyOf', 'oneOf'] as const) {
    const members = own[choice];
    if (Array.isArray(members)) {
      return fc.oneof(...members.map((member) => admitted(member as JsonValue, types, depth)));
    }
  }
  if (Object.keys(own).length === 0) {
    return fc.jsonValue({ maxDepth: 2 });
  }
  return typed(own, types, depth);
}

/** A value of a schema with a `type`. */
function typed(
  own: Schema,
  types: Readonly<Record<string, JsonValue>>,
  depth: number,
): fc.Arbitrary<unknown> {
  switch (own.type) {
    case 'integer':
      return fc
        .bigInt({ min: -(2n ** 70n), max: 2n ** 70n })
        .map(Number)
        .filter(Number.isSafeInteger);
    case 'number':
      return fc.double({ noNaN: true, noDefaultInfinity: true });
    case 'boolean':
      return fc.boolean();
    case 'null':
      return fc.constant(null);
    case 'string':
      return typeof own.pattern === 'string'
        ? fc.bigInt().map(String)
        : fc.string({ maxLength: 8 });
    case 'array':
      return arrayOf(own, types, depth);
    case 'object':
      return objectOf(own, types, depth);
    default:
      throw new Error(`No values for the schema ${JSON.stringify(own)}.`);
  }
}

function arrayOf(
  own: Schema,
  types: Readonly<Record<string, JsonValue>>,
  depth: number,
): fc.Arbitrary<unknown> {
  if (Array.isArray(own.prefixItems)) {
    return fc.tuple(...own.prefixItems.map((item) => admitted(item as JsonValue, types, depth)));
  }
  return depth === 0
    ? fc.constant([])
    : fc.array(admitted(own.items as JsonValue, types, depth), { maxLength: 3 });
}

function objectOf(
  own: Schema,
  types: Readonly<Record<string, JsonValue>>,
  depth: number,
): fc.Arbitrary<unknown> {
  if (own.additionalProperties !== undefined) {
    return depth === 0
      ? fc.constant({})
      : fc.dictionary(
          fc.string({ minLength: 1, maxLength: 4 }),
          admitted(own.additionalProperties as JsonValue, types, depth),
          { maxKeys: 3 },
        );
  }
  const properties = (own.properties ?? {}) as Readonly<Record<string, JsonValue>>;
  const required = (own.required ?? []) as readonly string[];
  return fc.record(
    Object.fromEntries(
      Object.entries(properties).map(([key, value]) => [key, admitted(value, types, depth)]),
    ),
    { requiredKeys: [...required] },
  );
}

/** Whether a value meets `schema`, its named types `types`, read by zod's JSON Schema reader. */
export function validator(
  schema: JsonValue,
  types: ProgramInterface['types']['read' | 'write'],
): (value: unknown) => boolean {
  const read = z.fromJSONSchema({ ...asObject(schema), $defs: types } as Parameters<
    typeof z.fromJSONSchema
  >[0]);
  // zod's integer is a safe one, and an integer past a double's range reads as a `BigInt`; the
  // schemas bound no integer's size, so a wider one meets them as the widest safe one does.
  return (value) => read.safeParse(JSON.parse(JSON.stringify(value, safe))).success;
}

function safe(_key: string, value: unknown): unknown {
  if (typeof value !== 'bigint' && !Number.isInteger(value)) {
    return value;
  }
  const number = Number(value);
  return Math.sign(number) * Math.min(Math.abs(number), Number.MAX_SAFE_INTEGER);
}

function asObject(schema: JsonValue): Readonly<Record<string, unknown>> {
  return typeof schema === 'object' && schema !== null && !Array.isArray(schema)
    ? (schema as Readonly<Record<string, unknown>>)
    : {};
}
