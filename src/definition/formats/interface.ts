/**
 * A program's interface (`ista build --interface`, proposal 26 §7): what a host reads of a built
 * program as data, so it derives its manifest, install forms, table schemas and the reach an admin
 * approves without a front end of its own. One document per build, describing exactly the module
 * written beside it (`program` is that module's identity).
 *
 * - **Types travel structured** (`KeyType`, definition/keys/extern-key.ts), never as key text a host
 *   would parse again; a JSON Schema alone loses a type's arguments (`Table<Balance>` is `{_key}` as
 *   JSON), so every named type a listed type mentions has its schema in `types`.
 * - **Schemas** are JSON Schema (2020-12) of a type's JSON the way it crosses (§17.4): what the
 *   program reads, a start's parameters and an extern's result, as its codecs read it; what it
 *   writes, a start's result, an extern's parameters, a constant's and an annotation's value, as
 *   they write it. `{"$ref": "#/$defs/<key>"}` names a type in `types` of the same direction,
 *   which a reader gives as the schema's `$defs` to validate with it.
 * - **A constant's value** is its §17.4 JSON, every function in it written as its start key, with
 *   where each JSON pointer into it is written in source. It carries its root type: the schema's
 *   `$ref`s into `types.write` give every part's, so a per-part type would mirror them, but for a
 *   part an `any` type holds (`held`), whose static type says nothing of the value's; its JSON is
 *   the held type's, with no tag of its own.
 * - **Annotations of types** stand apart from `types`, by declaration: a field's are one across a
 *   generic struct's instances (§5.5), while `types` keys each instance, and a schema would hold
 *   them twice, once per direction, and nowhere for a field its JSON leaves out.
 * - Locations are `<module>:<line>:<column>`, one-based, as traces write them.
 */

import { z } from 'zod';
import type { KeyType } from '../keys/extern-key.ts';
import { defineFormat } from './format.ts';

const persistence = z.enum(['live', 'ista']);

/** A declared type as a key spells it, structured (definition/keys/extern-key.ts). */
const keyType: z.ZodType<KeyType> = z.lazy(() =>
  z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('primitive'), name: z.string() }),
    z.strictObject({ kind: z.literal('named'), name: z.string(), arguments: z.array(keyType) }),
    z.strictObject({ kind: z.literal('parameter'), name: z.string() }),
    z.strictObject({ kind: z.literal('tuple'), elements: z.array(keyType) }),
    z.strictObject({
      kind: z.literal('anonymous'),
      fields: z.array(z.strictObject({ name: z.string(), type: keyType })),
    }),
    z.strictObject({
      kind: z.literal('function'),
      persistence: persistence.optional(),
      parameters: z.array(keyType),
      result: keyType,
    }),
    z.strictObject({ kind: z.literal('any'), traits: z.array(keyType) }),
    z.strictObject({ kind: z.literal('literal'), text: z.string() }),
    z.strictObject({ kind: z.literal('union'), members: z.array(keyType) }),
    z.strictObject({ kind: z.literal('meet'), parts: z.array(keyType) }),
    z.strictObject({ kind: z.literal('difference'), of: keyType, minus: keyType }),
  ]),
);

/** A JSON value, an integer beyond a double's range a bigint, as the format's codec reads it. */
export type JsonValue =
  | null
  | boolean
  | number
  | bigint
  | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

const jsonValue: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.null(),
    z.boolean(),
    z.number(),
    z.bigint(),
    z.string(),
    z.array(jsonValue),
    z.record(z.string(), jsonValue),
  ]),
);

/** A JSON Schema, as JSON. */
const schema = jsonValue;

const location = z.string();

/** A value crossing: its type and the schema of its JSON. */
const typed = z.strictObject({ type: keyType, schema });

const parameter = z.strictObject({ name: z.string(), type: keyType, schema });

/** A tool annotation (§9) on a declaration: its type, the schema of its JSON, and that JSON. */
const annotation = typed.extend({ value: jsonValue });

const annotations = z.array(annotation);

/**
 * A struct's or an enum's annotations (§5.5), each a `value`: its declaration's, as written, a type
 * parameter named there a `parameter` type, and its fields', an enum's by variant; a field crossing
 * by its JSON key, lining up with its schema's `properties`, one `@JsonSkip` leaves out, having no
 * key, by its name, apart. One per declaration, whatever its instances, since a field's annotations
 * name none of its type parameters. Generic over the value so lowering describes one in this shape
 * before its JSON is filled (`DeclarationAnnotations`).
 */
function declarationAnnotationsOf<Value extends z.ZodType>(value: Value) {
  const values = z.array(value);
  const fieldAnnotations = z.strictObject({
    fields: z.record(z.string(), values),
    skipped: z.record(z.string(), values),
  });
  return z.union([
    z.strictObject({ declaration: values, ...fieldAnnotations.shape }),
    z.strictObject({ declaration: values, variants: z.record(z.string(), fieldAnnotations) }),
  ]);
}

/** A struct's or an enum's annotations, each a `Value`. */
export type DeclarationAnnotations<Value> = z.output<
  ReturnType<typeof declarationAnnotationsOf<z.ZodType<Value>>>
>;

const start = z.strictObject({
  key: z.string(),
  /** Its kind, `live` or `ista`, which says where a host's call runs it (§17.3); null for an unmarked function. */
  mark: persistence.nullable(),
  async: z.boolean(),
  parameters: z.array(parameter),
  result: typed,
  location,
});

const extern = z.strictObject({
  key: z.string(),
  kind: z.enum(['fn', 'constant']),
  mark: persistence.nullable(),
  async: z.boolean(),
  /** The declaring module's canonical name. */
  module: z.string(),
  parameters: z.array(parameter),
  /** A function's result, a constant's type. */
  result: typed,
  annotations,
  location,
});

/** An exported constant: its type, the schema of its JSON as written, which names every part's type, and that JSON. */
const constant = typed.extend({
  value: jsonValue,
  annotations,
  /** Where each JSON pointer into `value` is written. */
  locations: z.record(z.string(), location),
  /**
   * What each part an `any` type holds is, by its JSON pointer: the type of its value and the
   * schema of its JSON, which the part's static type, `any(T)`, doesn't say.
   */
  held: z.record(z.string(), typed),
});

/**
 * A package's name and version, and the canonical path each of its own mounts leads to, symlinks
 * followed, by which a host binds the package's externs as its own host module keys them
 * (runtime/host/boundary/mounted-externs.ts).
 */
const heldPackage = z.strictObject({
  name: z.string(),
  version: z.string(),
  links: z.record(z.string(), z.string()),
});

const programInterface = z.strictObject({
  program: z.string(),
  /** Each package the program holds, by its canonical path (§13.2), the root's `/pkg` included. */
  packages: z.record(z.string(), heldPackage),
  /**
   * The schema of every named type a listed type mentions, by key, in each direction a schema
   * mentions it: as read where a schema read names it, as written where one written does.
   */
  types: z.strictObject({
    read: z.record(z.string(), schema),
    write: z.record(z.string(), schema),
  }),
  starts: z.array(start),
  /** Every host extern the module holds: any start may call any of them, so none lists its own. */
  externs: z.array(extern),
  constants: z.record(z.string(), constant),
  /**
   * The annotations of every struct and enum `types` names that has any, by its declaration's key
   * name (no type arguments), so a host-side tool reads a schema's annotations beside it.
   */
  annotations: z.record(z.string(), declarationAnnotationsOf(annotation)),
});

export type ProgramInterface = z.output<typeof programInterface>;
export type InterfaceStart = z.output<typeof start>;
export type InterfaceExtern = z.output<typeof extern>;

export const interfaceFormat = defineFormat('istalang-interface', 1, programInterface);
