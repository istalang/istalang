/**
 * Writing a JSON format's values: a zod schema compiled once into what writes its values' canonical
 * text (codec.ts) straight from memory. An instance writes its snapshot at every await and zod's own
 * encoding took most of that, checking what the toolchain itself had just made, copying it, and
 * leaving the copy to be written out.
 *
 * - **A codec writes its other side:** what its `encode` gives is written as its schema on disk.
 * - **What its schema refuses is refused** (a `TypeError`), its rules beyond the shape (a range, a
 *   pattern) included: what is written replaces what was, so a text no reader takes loses it.
 *   Two rules aren't run, as no format has one: a codec's on its value in memory, a record's on its keys.
 *   Whoever writes asks zod why, for a message naming where.
 * - **A union picks its branch** as every walk of a schema does (branches.ts).
 * - **A schema is compiled whole** as it is first asked, so one of a kind with no writer is refused
 *   by any value written, never by the first to hold that part.
 * - An object's keys are put in the canonical order as its schema is compiled, never per value.
 */

import type { z } from 'zod';
import { compareOrdered } from '../../foundation/language/values/order.ts';
import { branchChooser, discriminatorOf, unionBranches } from './branches.ts';
import { encodeJson, writtenObject } from './codec.ts';
import { mayBeAbsent, onlyLiteral, type ZodSchema } from './zod-schema.ts';

type Write = (value: unknown) => string;

const writers = new WeakMap<ZodSchema, Write>();

/** What writes a value of `schema`, as it is in memory, as canonical JSON; it throws where one doesn't fit. */
export function jsonWriterOf(schema: ZodSchema): Write {
  const known = writers.get(schema);
  if (known !== undefined) {
    return known;
  }
  // A schema may hold itself: a part asking for it as it is compiled gets this, which finds it then.
  writers.set(schema, (value) => jsonWriterOf(schema)(value));
  try {
    const write = checked(schema, compiled(schema));
    writers.set(schema, write);
    return write;
  } catch (error) {
    writers.delete(schema);
    throw error;
  }
}

/** `write`, once `schema`'s own rules beyond its kind (a whole number, a range, a pattern) hold. */
function checked(schema: ZodSchema, write: Write): Write {
  const { def, traits } = schema._zod;
  const own = traits.has('$ZodCheck') ? [schema as unknown as z.core.$ZodCheck] : [];
  const checks = [...own, ...(def.checks ?? [])];
  if (checks.length === 0) {
    return write;
  }
  return (value) => {
    const text = write(value);
    const payload: z.core.ParsePayload<never> = { value: value as never, issues: [] };
    for (const check of checks) {
      check._zod.check(payload);
    }
    const [issue] = payload.issues;
    return issue === undefined ? text : misfit(value, `what holds its ${issue.code} rule`);
  };
}

function compiled(schema: ZodSchema): Write {
  const { def } = (schema as z.core.$ZodTypes)._zod;
  switch (def.type) {
    case 'object':
      return objectWriter(def.shape);
    case 'record': {
      const write = jsonWriterOf(def.valueType);
      return (value) => writtenObject(fitting(value, isObject, 'an object'), write);
    }
    case 'array': {
      const write = jsonWriterOf(def.element);
      // `Array.from` visits a hole, which `map` leaves out.
      return (value) =>
        `[${Array.from(fitting(value, Array.isArray, 'an array'), write).join(',')}]`;
    }
    case 'tuple':
      return tupleWriter(def.items.map((item) => jsonWriterOf(item)));
    case 'union':
      return unionWriter(schema);
    case 'nullable': {
      const write = jsonWriterOf(def.innerType);
      return (value) => (value === null ? 'null' : write(value));
    }
    // An object leaves its absent value out.
    case 'optional':
      return jsonWriterOf(def.innerType);
    case 'lazy':
      return jsonWriterOf(def.getter());
    case 'pipe':
      return pipeWriter(def);
    case 'literal': {
      const only = onlyLiteral(def.values);
      const text = encodeJson(only);
      return (value) => (value === only ? text : misfit(value, text));
    }
    case 'enum': {
      const entries = new Set<unknown>(Object.values(def.entries));
      return (value) =>
        entries.has(value) ? encodeJson(value) : misfit(value, 'one of its choices');
    }
    case 'number':
      return (value) =>
        Number.isFinite(value) ? String(value) : misfit(value, 'a number JSON holds');
    case 'string':
    case 'boolean':
    case 'bigint':
      return (value) => (typeof value === def.type ? encodeJson(value) : misfit(value, def.type));
    case 'null':
      return (value) => (value === null ? 'null' : misfit(value, 'null'));
    case 'unknown':
      return encodeJson;
    default:
      throw new TypeError(`A zod ${def.type} has no JSON writer.`);
  }
}

function objectWriter(shape: Readonly<Record<string, ZodSchema>>): Write {
  const fields = Object.entries(shape)
    .sort(([left], [right]) => compareOrdered(left, right))
    .map(([name, type]) => ({
      name,
      key: `${JSON.stringify(name)}:`,
      write: jsonWriterOf(type),
      optional: mayBeAbsent(type),
    }));
  return (value) => {
    const object = fitting(value, isObject, 'an object');
    let text = '';
    let written = 0;
    for (const { name, key, write, optional } of fields) {
      const item = object[name];
      if (item !== undefined) {
        written += 1;
        text += `${text === '' ? '' : ','}${key}${write(item)}`;
      } else if (!optional) {
        misfit(item, `a value for ${name}`);
      }
    }
    if (Object.keys(object).length !== written) {
      refuseUndeclared(object, shape);
    }
    return `{${text}}`;
  };
}

/** Refuses `object` where it has a key `shape` lacks; a declared one holding undefined is no more than absent. */
function refuseUndeclared(object: object, shape: object): void {
  const undeclared = Object.keys(object).find((name) => !Object.hasOwn(shape, name));
  if (undeclared !== undefined) {
    misfit(object, `an object without ${undeclared}`);
  }
}

function tupleWriter(items: readonly Write[]): Write {
  return (value) => {
    const tuple = fitting(value, Array.isArray, 'a tuple');
    return tuple.length === items.length
      ? `[${items.map((write, at) => write(tuple[at])).join(',')}]`
      : misfit(value, `${String(items.length)} items`);
  };
}

function unionWriter(schema: ZodSchema): Write {
  const branches = unionBranches<Write>(
    schema,
    (_, written) => jsonWriterOf(written),
    () => 'null',
  );
  const chosen = branchChooser(branches, discriminatorOf(schema));
  return (value) => branches[chosen(value)]?.derived(value) ?? misfit(value, 'one of its union');
}

/** A codec's writer, by its side on disk; a pipe that converts nothing writes its value as it is. */
function pipeWriter({ in: onDisk, reverseTransform }: z.core.$ZodPipeDef): Write {
  const write = jsonWriterOf(onDisk);
  return reverseTransform === undefined
    ? write
    : (value) => write(reverseTransform(value, { value, issues: [] }));
}

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `value`, where `fits` says it is `expected`. */
function fitting<Fitting>(
  value: unknown,
  fits: (value: unknown) => value is Fitting,
  expected: string,
): Fitting {
  return fits(value) ? value : misfit(value, expected);
}

function misfit(value: unknown, expected: string): never {
  throw new TypeError(`Expected ${expected}, not ${typeof value}.`);
}
