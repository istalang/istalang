/**
 * What compiled code builds values with: a composite, by its one layout
 * (definition/values/builders.ts), and a map of its entries, each born held by the register it lands
 * in unless the code says none; a spread's items and a map spread's entries, each held again by the
 * value they are copied into; an array or a `Map` being built, appended to in place where nothing
 * else holds it (holders/lifetimes/index.ts `owned`); a value put into a union where its placement
 * says, which a shared entry reads from its dictionary, and a literal union's value as its literal,
 * read off its type; and a new cell (§7.3, §6.4), held by the register it lands in when its value is
 * counted.
 */

import type { Placement } from '../../../definition/tables/placement.ts';
import type { RunType } from '../../../definition/tables/types.ts';
import {
  addHolders,
  arrayValue,
  closureValue,
  structValue,
  tupleValue,
  variantValue,
} from '../../../definition/values/builders.ts';
import type { RuntimeValues } from '../../../definition/values/equality.ts';
import type { CompositeValue, Value } from '../../../definition/values/values.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { Lifetimes } from '../holders/lifetimes/index.ts';
import { Cell } from '../objects/cell.ts';

type VariantValue = Extract<CompositeValue, { kind: 'variant' }>;

/** The holders a value compiled code builds is born with: its register, where that is `counted`. */
const bornWith = (counted: boolean): number => (counted ? 1 : 0);

/**
 * The composites compiled code builds, born held by the register they land in unless it isn't
 * counted (codegen/instructions/holders.ts `builtInto`): most land in a counted one.
 */
const bornHeld = {
  tuple: (elements: Value[], counted = true): Value => tupleValue(elements, bornWith(counted)),
  struct: (type: number, fields: Value[], counted = true): Value =>
    structValue(type, fields, bornWith(counted)),
  variant: (type: number, variant: number, fields: Value[], counted = true): Value =>
    variantValue(type, variant, fields, bornWith(counted)),
  array: (elements: Value[], counted = true): Value => arrayValue(elements, bornWith(counted)),
  closure: (entry: number, captures: Value[], counted = true, dictionary?: number): Value =>
    closureValue(entry, captures, bornWith(counted), dictionary),
};

export class ValueBuilders {
  readonly #lifetimes: Lifetimes;
  readonly #values: RuntimeValues;
  readonly #newId: () => number;
  readonly #types: readonly RunType[];

  constructor(
    lifetimes: Lifetimes,
    values: RuntimeValues,
    types: readonly RunType[],
    newId: () => number,
  ) {
    this.#lifetimes = lifetimes;
    this.#values = values;
    this.#newId = newId;
    this.#types = types;
  }

  readonly tuple = bornHeld.tuple;
  readonly struct = bornHeld.struct;
  readonly variant = bornHeld.variant;
  readonly array = bornHeld.array;
  readonly closure = bornHeld.closure;

  /** A map of `entries`, born held where `counted`, as the composites are. */
  readonly mapOf = (entries: readonly (readonly [Value, Value])[], counted = true): Value => {
    const made = this.#values.mapOf(entries);
    addHolders(made, bornWith(counted));
    return made;
  };

  /** The items of the array `value`, each held again when `counted`, as a spread copies them. */
  readonly items = (value: Value, counted: boolean): readonly Value[] => {
    const { elements } = value as { readonly elements: readonly Value[] };
    this.#keptAgain(elements, counted);
    return elements;
  };

  /** The entries of the map `value`, keys and values held again when `counted`. */
  readonly entries = (value: Value, counted: boolean): readonly (readonly [Value, Value])[] => {
    const { entries } = value as { readonly entries: readonly (readonly [Value, Value])[] };
    this.#keptAgain(entries.flat(), counted);
    return entries;
  };

  /** `collection`, an array, with `item` appended, both moved in. */
  readonly append = (collection: Value, item: Value): Value => {
    const own = this.#lifetimes.owned(collection as CompositeValue) as { elements: Value[] };
    own.elements.push(item);
    return own as unknown as Value;
  };

  /** `collection`, a `Map`, with `key` set to `value`, all moved in; a pair replaced let go of when `counted`. */
  readonly appendEntry = (collection: Value, key: Value, value: Value, counted: boolean): Value => {
    const own = this.#lifetimes.owned(collection as CompositeValue);
    const replaced = this.#values.setEntryInPlace(own as never, key, value);
    if (counted && replaced !== undefined) {
      this.#lifetimes.letGo(replaced[0], replaced[1]);
    }
    return own as Value;
  };

  /**
   * `value`, moved in, as a value of the union entry `type` where `placement` puts it
   * (definition/instructions/data.ts `intoUnion`), held by the register it lands in when `counted`, as the composites are.
   * A union's value goes in as a new variant, holding its fields again or its literal, so the old
   * one is let go of.
   */
  readonly intoUnion = (
    value: Value,
    placement: Placement,
    type: number | undefined,
    counted = true,
  ): Value => {
    const built = (variant: number, fields: readonly Value[]): Value =>
      variantValue(
        type ?? unreachable('A variant is built of a named type.'),
        variant,
        [...fields],
        bornWith(counted),
      );
    switch (placement.kind) {
      case 'itself':
        return value;
      case 'member':
        return built(placement.variant, [value]);
      case 'members': {
        const { variant, fields } = value as VariantValue;
        const into = placement.variants[variant] ?? unreachable('A member ruled out goes nowhere.');
        if (typeof into === 'number') {
          this.#keptAgain(fields, counted);
        }
        const made =
          typeof into === 'number'
            ? built(into, fields)
            : built(into.literalIn, [this.literalOf(value)]);
        if (counted) {
          this.#lifetimes.letGo(value);
        }
        return made;
      }
      default: {
        const unhandled: never = placement;
        return unhandled;
      }
    }
  };

  /** The literal `value`, a literal union's, stands for: its variant's (definition/tables/types.ts). */
  readonly literalOf = (value: Value): Value => {
    const { type, variant } = value as VariantValue;
    const entry = this.#types[type];
    const literal = entry?.kind === 'enum' ? entry.variants[variant]?.literal : undefined;
    return (
      literal ?? unreachable(`Variant ${String(variant)} of type ${String(type)} is no literal.`)
    );
  };

  /**
   * A new cell holding `value`, moved in, which it lets go of as it goes when `valueCounted`; held
   * by the register it lands in when `counted`, its own holders counted. A shared struct's, of type
   * entry `disposing`, runs the `dispose` it declares as it is let go of.
   */
  readonly cell = (
    value: Value,
    valueCounted: boolean,
    counted: boolean,
    disposing?: number,
  ): Cell => {
    const made = new Cell(this.#newId(), value, { valueCounted, counted }, disposing);
    this.#lifetimes.hold(made as unknown as Value);
    return made;
  };

  #keptAgain(values: readonly Value[], counted: boolean): void {
    if (counted) {
      for (const value of values) {
        this.#lifetimes.hold(value);
      }
    }
  }
}
