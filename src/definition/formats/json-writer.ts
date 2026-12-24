/**
 * Writing a JSON format's values: a zod schema compiled once into what writes its values' canonical
 * text (codec.ts) straight from memory. An instance writes its snapshot at every await and zod's own
 * encoding took most of that, checking what the toolchain itself had just made, copying it, and
 * leaving the copy to be written out.
 *
 * - **A codec writes its other side:** what its `encode` gives is written as its schema on disk.
 * - **What doesn't fit the shape is refused** (a `TypeError`): a kind, a literal, a key missing or
 *   not declared. A rule beyond the shape (a range, a pattern) is held where the text is read, as a
 *   Definition's is (binary-format.ts). Whoever writes asks zod why, for a message naming where.
 * - **A union picks its branch** as Avro's does (avro/branches.ts).
 * - An object's keys are put in the canonical order as its schema is compiled, never per value.
 */

import type { z } from 'zod';
import { compareOrdered } from '../../foundation/language/values/order.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import type { ZodSchema } from './avro/avsc-types.ts';
import { branchChooser, discriminatorOf, onlyLiteral, unionBranches } from './avro/branches.ts';
import { encodeJson } from './codec.ts';

type Write = (value: unknown) => string;

const writers = new WeakMap<ZodSchema, Write>();

/** What writes a value of `schema`, as it is in memory, as canonical JSON; it throws where one doesn't fit. */
export function jsonWriterOf(schema: ZodSchema): Write {
  return memo(writers, schema, () => compiled(schema));
}

/** The writer of a part, compiled as it is first asked: a schema may hold itself. */
function partWriterOf(schema: ZodSchema): Write {
  let write: Write | undefined;
  return (value) => {
    write ??= jsonWriterOf(schema);
    return write(value);
  };
}

function compiled(schema: ZodSchema): Write {
  const { def } = (schema as z.core.$ZodTypes)._zod;
  switch (def.type) {
    case 'object':
      return objectWriter(def.shape);
    case 'record': {
      const write = partWriterOf(def.valueType);
      return (value) =>
        `{${Object.entries(fitting(value, isObject, 'an object'))
          .sort(([left], [right]) => compareOrdered(left, right))
          .map(([key, item]) => `${JSON.stringify(key)}:${write(item)}`)
          .join(',')}}`;
    }
    case 'array': {
      const write = partWriterOf(def.element);
      return (value) => `[${fitting(value, Array.isArray, 'an array').map(write).join(',')}]`;
    }
    case 'tuple':
      return tupleWriter(def.items.map(partWriterOf));
    case 'union':
      return unionWriter(schema);
    case 'nullable': {
      const write = partWriterOf(def.innerType);
      return (value) => (value === null ? 'null' : write(value));
    }
    // An object leaves its absent value out.
    case 'optional':
      return partWriterOf(def.innerType);
    case 'lazy':
      return partWriterOf(def.getter());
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
    case 'number': {
      const whole = 'format' in def && def.format === 'safeint';
      const fits = whole ? Number.isSafeInteger : Number.isFinite;
      return (value) => (fits(value) ? String(value) : misfit(value, 'a number JSON holds'));
    }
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
      write: partWriterOf(type),
      optional: type._zod.optin === 'optional' || type._zod.def.type === 'unknown',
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
  const undeclared = Object.keys(object).find((name) => !(name in shape));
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
  const branches = unionBranches<Write>(schema, partWriterOf, () => 'null');
  const chosen = branchChooser(branches, discriminatorOf(schema));
  return (value) => branches[chosen(value)]?.derived(value) ?? misfit(value, 'one of its union');
}

/** A codec's writer, by its side on disk; a pipe that converts nothing writes its value as it is. */
function pipeWriter({ in: onDisk, reverseTransform }: z.core.$ZodPipeDef): Write {
  const write = partWriterOf(onDisk);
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
