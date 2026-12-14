/**
 * Values as they are persisted: constants in a Definition, and the heap and registers in a
 * snapshot.
 *
 * `Unit` is `null`. Composite values reference types, functions and heap objects by index into
 * the Definition's tables and the snapshot's object list (definition.md, "Values").
 *
 * A handle (a slot, future, shared cell or other heap object) exists only inside a running
 * instance. Constants never contain one; ../validation/references.ts rejects any that do.
 *
 * Their codecs to disk are in on-disk.ts, building and narrowing one kind in kinds.ts, and how deep
 * one may persist in depth.ts.
 */

import type { MapOf } from '../../foundation/language/values/index.ts';
import {
  arrayValue,
  closureValue,
  mapValue,
  structValue,
  tupleValue,
  variantValue,
} from './builders.ts';

export const specialFloats = ['NaN', 'Infinity', '-Infinity', '-0'] as const;

export type SpecialFloat = (typeof specialFloats)[number];

/*
 * The composite shapes, over a child type: `Value` in memory, `ValueOnDisk` on disk. They are
 * interfaces because a recursive type can refer to itself only through one. A map's is the
 * language's (foundation/language/values/index.ts), whose `==` and map keys every representation
 * shares.
 */
interface TupleOf<Child> {
  kind: 'tuple';
  elements: Child[];
}
interface StructOf<Child> {
  kind: 'struct';
  type: number;
  fields: Child[];
}
interface VariantOf<Child> {
  kind: 'variant';
  type: number;
  variant: number;
  fields: Child[];
}
interface ArrayOf<Child> {
  kind: 'array';
  elements: Child[];
}
export interface ClosureOf<Child> {
  kind: 'closure';
  function: number;
  captures: Child[];
  /** Its instance's dictionary, where its entry is shared (../tables/dictionaries.ts). */
  dictionary?: number | undefined;
}
export interface ExternValue {
  kind: 'extern';
  type: number;
  payload: unknown;
}
interface HandleValue {
  kind: 'handle';
  object: number;
}

export type Value =
  | null
  | boolean
  | string
  | bigint
  | number
  | TupleOf<Value>
  | StructOf<Value>
  | VariantOf<Value>
  | ArrayOf<Value>
  | MapOf<Value>
  | ClosureOf<Value>
  | ExternValue
  | HandleValue;

/**
 * A value as persisted text holds it, before the codecs; exported because the declarations of every
 * schema built on `value` name it.
 */
export type ValueOnDisk =
  | null
  | boolean
  | string
  | number
  | bigint
  | { kind: 'float'; value: number | bigint | SpecialFloat }
  | TupleOf<ValueOnDisk>
  | StructOf<ValueOnDisk>
  | VariantOf<ValueOnDisk>
  | ArrayOf<ValueOnDisk>
  | MapOf<ValueOnDisk>
  | ClosureOf<ValueOnDisk>
  | ExternValue
  | HandleValue;

/** A value that contains other values. */
export type CompositeValue = Exclude<Value, null | boolean | string | bigint | number>;

/** Whether a value has parts, so it can be walked with `childValues`. */
export function isComposite(candidate: Value): candidate is CompositeValue {
  return candidate !== null && typeof candidate === 'object';
}

/** The values directly inside a composite value; the one place that knows where they are. */
export function childValues(composite: CompositeValue): readonly Value[] {
  switch (composite.kind) {
    case 'tuple':
    case 'array':
      return composite.elements;
    case 'struct':
    case 'variant':
      return composite.fields;
    case 'map':
      return composite.entries.flat();
    case 'closure':
      return composite.captures;
    case 'extern':
    case 'handle':
      return [];
    default: {
      const unhandled: never = composite;
      return unhandled;
    }
  }
}

/**
 * `composite` with the values directly inside it replaced by `children`, given in `childValues`'
 * order: the one place that knows how to rebuild them, each through its kind's constructor.
 */
export function withChildValues(
  composite: CompositeValue,
  children: readonly Value[],
): CompositeValue {
  switch (composite.kind) {
    case 'tuple':
      return tupleValue([...children]);
    case 'array':
      return arrayValue([...children]);
    case 'struct':
      return structValue(composite.type, [...children]);
    case 'variant':
      return variantValue(composite.type, composite.variant, [...children]);
    case 'map':
      return mapValue(
        composite.entries.map((_, index): [Value, Value] => [
          children[2 * index] as Value,
          children[2 * index + 1] as Value,
        ]),
      );
    case 'closure':
      return closureValue(composite.function, [...children], 0, composite.dictionary);
    case 'extern':
    case 'handle':
      return composite;
    default: {
      const unhandled: never = composite;
      return unhandled;
    }
  }
}
