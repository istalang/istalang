/**
 * Values a program interface's JSON Schema admits (definition/formats/interface.ts), generated, for
 * property tests holding a schema to the codecs it describes. It reads the keywords the toolchain's
 * schemas use (compiler lowering/synthesized/boundary/program-interface/json-schemas.ts), and fails
 * on any other, so a new keyword there is generated here too.
 *
 * A `Float`'s `null` is never generated: a codec writes NaN as `null` but can't read it back
 * (§17.4), so a schema describing what is written admits more than a decoder reads.
 */

import fc from 'fast-check';
import type { JsonSchema } from '../definition/formats/interface.ts';

type Schema = Readonly<Record<string, unknown>>;

/** The values `schema` admits, its `$ref`s resolved in `types`. */
export function admitted(
  schema: JsonSchema,
  types: Readonly<Record<string, JsonSchema>>,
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
      return fc.oneof(...members.map((member) => admitted(member as JsonSchema, types, depth)));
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
  types: Readonly<Record<string, JsonSchema>>,
  depth: number,
): fc.Arbitrary<unknown> {
  const type = Array.isArray(own.type) ? own.type.find((each) => each !== 'null') : own.type;
  switch (type) {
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
  types: Readonly<Record<string, JsonSchema>>,
  depth: number,
): fc.Arbitrary<unknown> {
  if (Array.isArray(own.prefixItems)) {
    return fc.tuple(...own.prefixItems.map((item) => admitted(item as JsonSchema, types, depth)));
  }
  return depth === 0
    ? fc.constant([])
    : fc.array(admitted(own.items as JsonSchema, types, depth), { maxLength: 3 });
}

function objectOf(
  own: Schema,
  types: Readonly<Record<string, JsonSchema>>,
  depth: number,
): fc.Arbitrary<unknown> {
  if (own.additionalProperties !== undefined) {
    return depth === 0
      ? fc.constant({})
      : fc.dictionary(
          fc.string({ minLength: 1, maxLength: 4 }),
          admitted(own.additionalProperties as JsonSchema, types, depth),
          { maxKeys: 3 },
        );
  }
  const properties = (own.properties ?? {}) as Readonly<Record<string, JsonSchema>>;
  const required = (own.required ?? []) as readonly string[];
  return fc.record(
    Object.fromEntries(
      Object.entries(properties).map(([key, value]) => [key, admitted(value, types, depth)]),
    ),
    { requiredKeys: [...required] },
  );
}
