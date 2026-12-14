/**
 * Building one kind of value: a tuple, a struct, a variant, an array, a map, a closure, a handle, an
 * extern value.
 *
 * - **The one home of each composite's layout** as code builds it: TypeScript and compiled code
 *   alike (codegen/instructions/index.ts calls these through the run), so a layout changes here
 *   alone.
 * - A builder takes the array it is given as the value's own, copying nothing: its caller made it.
 * - **Each builder reserves the node's count of holders** as it constructs it, as the runtime keeps
 *   it (runtime/run/holders/lifetimes/), so every node keeps one shape: `holders`, the holders its
 *   caller already counts (compiled code's register, so no hold follows a construction), or none
 *   yet, which lets the runtime tell a value just built from one held. It is a private field, not a property: codecs,
 *   spreads, `==`, JSON and tests read a value as the plain data it spells, so the count stays out
 *   of its keys. A private field installed on a plain object (`Returning` hands its argument back
 *   as the object the field initializer runs on) is invisible to all of them and costs a
 *   builder a few nanoseconds, where a non-enumerable property, `Object.defineProperty`, cost
 *   each allocation ~100. A node made otherwise (a literal, a decoded value) reads as held by none,
 *   and is given the field the first time its count is set. `Infinity` pins a node: a hold or a
 *   let-go leaves the count as it is.
 * - **A composite is constructed, not a literal** (`plainConstructor`): still a plain object, but
 *   one with no allocation site. V8 pretenures a literal's site once most of what it allocated
 *   outlives a scavenge; the one site building every struct, or every closure, mixes a form's
 *   long-lived values with its temporaries, so all of them went to the old generation, and a
 *   change of FormBuilder's supplier form took 22% longer than with a literal per site.
 */

import type { ClosureOf, CompositeValue, ExternValue, Value } from './values.ts';

type Composite<Kind extends CompositeValue['kind']> = Extract<CompositeValue, { kind: Kind }>;

/**
 * Hands its argument back, so a subclass's field initializers install on that object: a function,
 * not a class, whose constructor would have to return a value it didn't make.
 */
function returning(node: object): object {
  return node;
}

class Counted extends (returning as unknown as new (node: object) => object) {
  // biome-ignore lint/style/useReadonlyClassProperties: `add` writes it on the node it is given.
  #holders = 0;

  /** How many holders `node` has; none for a node no count was ever set on. */
  static of(node: object): number {
    return #holders in node ? node.#holders : 0;
  }

  /** Adds `change` to `node`'s count of holders, held by none where it has no field yet; the sum. */
  static add(node: object, change: number): number {
    const counted = #holders in node ? node : new Counted(node);
    counted.#holders += change;
    return counted.#holders;
  }

  /** Reserves the field on `node`, a constructor's value, held by `holders` already; `node`. */
  static reserve<Node extends object>(node: Node, holders: number): Node {
    new Counted(node).#holders = holders;
    return node;
  }
}

/**
 * How many holders `held` has, a composite node or a run's object (runtime/run/objects/), each
 * counted alike; `Infinity` for a pinned node.
 */
export const holdersOf: (held: object) => number = Counted.of;

/** Adds `change` to how many holders `held`, a node or a run's object, has; how many it has then. */
export const addHolders: (held: object, change: number) => number = Counted.add;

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

/** A tuple of `elements`, held by `holders`. */
export function tupleValue(elements: Value[], holders = 0): Composite<'tuple'> {
  return Counted.reserve(new Tuple(elements), holders);
}

/** A value of struct entry `type`, holding `fields` in its declared order, held by `holders`. */
export function structValue(type: number, fields: Value[], holders = 0): Composite<'struct'> {
  return Counted.reserve(new Struct(type, fields), holders);
}

/** Variant `variant` of enum entry `type`, holding `fields`, held by `holders`. */
export function variantValue(
  type: number,
  variant: number,
  fields: Value[],
  holders = 0,
): Composite<'variant'> {
  return Counted.reserve(new Variant(type, variant, fields), holders);
}

/** An array of `elements`, held by `holders`. */
export function arrayValue(elements: Value[], holders = 0): Composite<'array'> {
  return Counted.reserve(new ArrayOfValues(elements), holders);
}

/**
 * A map of `entries`, in their order, taken as they are: its builder sets them through the value
 * semantics (equality.ts), which keep its keys distinct.
 */
export function mapValue(entries: (readonly [Value, Value])[]): Composite<'map'> {
  return Counted.reserve(new MapOfValues(entries), 0);
}

/**
 * A closure of entry `entry` carrying `captures`, held by `holders`, and `dictionary`, its
 * instance's, where the entry is shared.
 */
export function closureValue(
  entry: number,
  captures: Value[],
  holders = 0,
  dictionary?: number,
): ClosureOf<Value> {
  return dictionary === undefined
    ? Counted.reserve(new Closure(entry, captures), holders)
    : Counted.reserve(new SharedClosure(entry, captures, dictionary), holders);
}

/** A value of extern type entry `type`, holding `payload`. */
export function externValue(type: number, payload: unknown): ExternValue {
  return { kind: 'extern', type, payload };
}

/** A handle to heap object `object`. */
export function handleTo(object: number): Value {
  return { kind: 'handle', object };
}
