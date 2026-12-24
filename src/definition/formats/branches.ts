/**
 * A union's branches, one way for all that walks a schema: Avro types (avro/), a JSON format's
 * writer (json-writer.ts) and a Definition's references (../references.ts). Nested unions are
 * flattened, since Avro's can't nest, and each value picks its branch by its JavaScript type and,
 * among objects, by the literal field that tells them apart (a discriminated union's key, else the
 * first one every branch has), or, where none does, by the field each requires that no other
 * declares. A union no such rule tells apart is refused as its form is derived, never guessed at as
 * a value is written.
 */

import type { z } from 'zod';
import { type AvroPrimitive, customForm } from './avro/forms.ts';
import { mayBeAbsent, onlyLiteral, type ZodSchema } from './zod-schema.ts';

/** What a JavaScript value is, as far as choosing a union's branch for it goes. */
type Bucket = 'absent' | 'null' | 'boolean' | 'string' | 'number' | 'bigint' | 'array' | 'object';

/**
 * A union's branch: what a walk derives of it (its Avro schema, its writer), the values it takes,
 * and, an object's, its literal fields and every field's name, with whether it is required.
 */
export interface Branch<Derived> {
  readonly derived: Derived;
  readonly bucket: Bucket;
  readonly tags: ReadonlyMap<string, unknown>;
  readonly fields: ReadonlyMap<string, 'required' | 'optional'>;
}

const primitiveBuckets: Readonly<Record<AvroPrimitive, Bucket>> = {
  boolean: 'boolean',
  long: 'number',
  double: 'number',
  string: 'string',
};

/**
 * The branches of the union `schema`, its nested unions flattened: each leaf with what `derive` makes
 * of it, an optional's absent value with `absent`. A leaf is what a value is in memory; `derive` is
 * given too the outermost codec it stands behind, itself where none, which alone knows its text.
 */
export function unionBranches<Derived>(
  schema: ZodSchema,
  derive: (leaf: ZodSchema, written: ZodSchema) => Derived,
  absent: Derived,
  written?: ZodSchema,
): readonly Branch<Derived>[] {
  const { def } = (schema as z.core.$ZodTypes)._zod;
  switch (def.type) {
    case 'union':
      return def.options.flatMap((option) => unionBranches(option, derive, absent, written));
    case 'optional':
      return [
        { derived: absent, bucket: 'absent', tags: new Map(), fields: new Map() },
        ...unionBranches(def.innerType, derive, absent, written),
      ];
    case 'pipe':
      return unionBranches(def.out, derive, absent, written ?? schema);
    default:
      return [
        {
          derived: derive(schema, written ?? schema),
          bucket: bucketOf(schema),
          tags: tagsOf(schema),
          fields: fieldsOf(schema),
        },
      ];
  }
}

/** What values a union's leaf takes, by their JavaScript type. */
function bucketOf(schema: ZodSchema): Bucket {
  const { def } = (schema as z.core.$ZodTypes)._zod;
  switch (def.type) {
    case 'null':
    case 'boolean':
    case 'string':
    case 'number':
    case 'bigint':
    case 'array':
    case 'object':
      return def.type;
    case 'enum':
      return 'string';
    case 'tuple':
      return 'array';
    case 'record':
      return 'object';
    case 'literal':
      return bucketOfValue(onlyLiteral(def.values));
    case 'custom':
      return primitiveBuckets[customForm(schema)];
    default:
      throw new TypeError(`A zod ${def.type} can't be a branch of a union.`);
  }
}

/** An object's fields that are a literal of one value, by name. */
function tagsOf(schema: ZodSchema): ReadonlyMap<string, unknown> {
  const { def } = (schema as z.core.$ZodTypes)._zod;
  if (def.type !== 'object') {
    return new Map();
  }
  return new Map(
    Object.entries(def.shape).flatMap(([field, type]) => {
      const { def: fieldDef } = (type as z.core.$ZodTypes)._zod;
      return fieldDef.type === 'literal' && fieldDef.values.length === 1
        ? [[field, fieldDef.values[0]] as const]
        : [];
    }),
  );
}

/** An object's fields, by name, with whether each is required. */
function fieldsOf(schema: ZodSchema): Branch<unknown>['fields'] {
  const { def } = (schema as z.core.$ZodTypes)._zod;
  return new Map(
    Object.entries(def.type === 'object' ? def.shape : {}).map(([field, type]) => [
      field,
      mayBeAbsent(type) ? 'optional' : 'required',
    ]),
  );
}

/** The key a discriminated union names, which its objects' branches are told apart by. */
export function discriminatorOf(schema: ZodSchema): string | undefined {
  const { def } = (schema as z.core.$ZodTypes)._zod;
  return def.type === 'union' && 'discriminator' in def && typeof def.discriminator === 'string'
    ? def.discriminator
    : undefined;
}

function bucketOfValue(value: unknown): Bucket {
  if (value === undefined) {
    return 'absent';
  }
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'array';
  }
  return typeof value as Bucket;
}

/** How a value picks its branch of `branches`, telling objects apart by `discriminator` if named. */
export function branchChooser(
  branches: readonly Branch<unknown>[],
  discriminator: string | undefined,
): (value: unknown) => number {
  const byBucket = new Map<Bucket, number>();
  const objects: number[] = [];
  branches.forEach(({ bucket }, at) => {
    if (bucket === 'object') {
      objects.push(at);
    } else if (byBucket.has(bucket)) {
      throw new TypeError(`Nothing tells a union's two ${bucket} branches apart.`);
    } else {
      byBucket.set(bucket, at);
    }
  });
  const [onlyObject] = objects;
  if (objects.length === 1 && onlyObject !== undefined) {
    byBucket.set('object', onlyObject);
  }
  const objectBranches = objects.flatMap((at) => {
    const branch = branches[at];
    return branch === undefined ? [] : [{ ...branch, at }];
  });
  const objectAt =
    objects.length > 1 ? objectChooser(objectBranches, discriminator) : () => undefined;
  return (value) => {
    const bucket = bucketOfValue(value);
    const at =
      byBucket.get(bucket) ?? (bucket === 'object' ? objectAt(value as Fields) : undefined);
    return at ?? noBranch(`a ${bucket}`);
  };
}

function noBranch(which: string): never {
  throw new TypeError(`No branch of the union takes ${which}.`);
}

type Fields = Readonly<Record<string, unknown>>;

/** A union's branch taking objects, and its place among all its branches. */
type ObjectBranch = Branch<unknown> & { readonly at: number };

/** How an object picks its branch of `objects` (the banner). */
function objectChooser(
  objects: readonly ObjectBranch[],
  discriminator: string | undefined,
): (value: Fields) => number {
  const tag = tagOf(objects, discriminator);
  if (tag !== undefined) {
    const byTag = new Map(objects.map(({ tags, at }) => [tags.get(tag), at]));
    return (value) =>
      byTag.get(value[tag]) ?? noBranch(`an object whose ${tag} is ${String(value[tag])}`);
  }
  const byField = objects.map((branch) => ({ field: ownFieldOf(branch, objects), at: branch.at }));
  return (value) =>
    byField.find(({ field }) => value[field] !== undefined)?.at ??
    noBranch(`an object with none of ${byField.map(({ field }) => field).join(', ')}`);
}

/** The field `branch` requires that no other of `objects` declares; throws where it has none. */
function ownFieldOf(branch: ObjectBranch, objects: readonly ObjectBranch[]): string {
  const own = [...branch.fields].find(
    ([field, needed]) =>
      needed === 'required' &&
      objects.every((other) => other === branch || !other.fields.has(field)),
  );
  if (own === undefined) {
    throw new TypeError("No field tells a union's objects apart.");
  }
  return own[0];
}

/** The literal field that tells `objects` apart: `discriminator`, else the first that does, if any. */
function tagOf(
  objects: readonly ObjectBranch[],
  discriminator: string | undefined,
): string | undefined {
  const [first] = objects;
  const candidates =
    discriminator === undefined ? [...(first?.tags.keys() ?? [])] : [discriminator];
  return candidates.find((field) => {
    const values = objects.map((branch) => branch.tags.get(field));
    return values.every((value) => value !== undefined) && new Set(values).size === values.length;
  });
}
