/**
 * Building one kind of value: a tuple, a struct, a variant, an array, a map, a closure, a handle, an
 * extern value.
 *
 * - **The one home of each composite's layout** as code builds it: TypeScript and compiled code
 *   alike (codegen/instructions/index.ts calls these through the run), so a layout changes here
 *   alone.
 * - A builder takes the array it is given as the value's own, copying nothing: its caller made it.
 * - **A composite is constructed, not a literal** (`plainConstructor`): still a plain object, but
 *   one with no allocation site. V8 pretenures a literal's site once most of what it allocated
 *   outlives a scavenge; the one site building every struct, or every closure, mixes a form's
 *   long-lived values with its temporaries, so all of them went to the old generation, and a
 *   change of FormBuilder's supplier form took 22% longer than with a literal per site.
 */

import type { ClosureOf, CompositeValue, ExternValue, Value } from './values.ts';

type Composite<Kind extends CompositeValue['kind']> = Extract<CompositeValue, { kind: Kind }>;

/**
 * `init` as a constructor of plain objects: their prototype `Object.prototype`, their own fields
 * those `init` sets, in its order. Plain, not a class's: values also come as literals (constants,
 * decoded snapshots), and every reader, codec and test treats a value as the plain data it spells.
 */
function plainConstructor<Args extends unknown[], Made>(
  init: (this: Made, ...given: Args) => void,
): new (
  ...given: Args
) => Made {
  init.prototype = Object.prototype;
  return init as unknown as new (
    ...given: Args
  ) => Made;
}

const Tuple = plainConstructor(function (this: Composite<'tuple'>, elements: Value[]) {
  this.kind = 'tuple';
  this.elements = elements;
});

const Struct = plainConstructor(function (
  this: Composite<'struct'>,
  type: number,
  fields: Value[],
) {
  this.kind = 'struct';
  this.type = type;
  this.fields = fields;
});

const Variant = plainConstructor(function (
  this: Composite<'variant'>,
  type: number,
  variant: number,
  fields: Value[],
) {
  this.kind = 'variant';
  this.type = type;
  this.variant = variant;
  this.fields = fields;
});

const ArrayOfValues = plainConstructor(function (this: Composite<'array'>, elements: Value[]) {
  this.kind = 'array';
  this.elements = elements;
});

const MapOfValues = plainConstructor(function (
  this: { kind: 'map'; entries: (readonly [Value, Value])[] },
  entries: (readonly [Value, Value])[],
) {
  this.kind = 'map';
  this.entries = entries;
});

const Closure = plainConstructor(function (
  this: ClosureOf<Value>,
  entry: number,
  captures: Value[],
) {
  this.kind = 'closure';
  this.function = entry;
  this.captures = captures;
});

const SharedClosure = plainConstructor(function (
  this: ClosureOf<Value>,
  entry: number,
  captures: Value[],
  dictionary: number,
) {
  this.kind = 'closure';
  this.function = entry;
  this.captures = captures;
  this.dictionary = dictionary;
});

/** A tuple of `elements`. */
export function tupleValue(elements: Value[]): Composite<'tuple'> {
  return new Tuple(elements);
}

/** A value of struct entry `type`, holding `fields` in its declared order. */
export function structValue(type: number, fields: Value[]): Composite<'struct'> {
  return new Struct(type, fields);
}

/** Variant `variant` of enum entry `type`, holding `fields`. */
export function variantValue(type: number, variant: number, fields: Value[]): Composite<'variant'> {
  return new Variant(type, variant, fields);
}

/** An array of `elements`. */
export function arrayValue(elements: Value[]): Composite<'array'> {
  return new ArrayOfValues(elements);
}

/**
 * A map of `entries`, in their order, taken as they are: its builder sets them through the value
 * semantics (equality.ts), which keep its keys distinct.
 */
export function mapValue(entries: (readonly [Value, Value])[]): Composite<'map'> {
  return new MapOfValues(entries);
}

/**
 * A closure of entry `entry` carrying `captures`, and `dictionary`, its instance's, where the entry
 * is shared.
 */
export function closureValue(
  entry: number,
  captures: Value[],
  dictionary?: number,
): ClosureOf<Value> {
  return dictionary === undefined
    ? new Closure(entry, captures)
    : new SharedClosure(entry, captures, dictionary);
}

/** A value of extern type entry `type`, holding `payload`. */
export function externValue(type: number, payload: unknown): ExternValue {
  return { kind: 'extern', type, payload };
}

/** A handle to heap object `object`. */
export function handleTo(object: number): Value {
  return { kind: 'handle', object };
}
