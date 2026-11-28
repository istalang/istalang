/**
 * A compile-time constant's value as plain data (§5.1): what tooling reads of a module's constant,
 * such as the toolchain reading a package's manifest (proposal 18), with no type of the checker's.
 * Struct and variant fields are named, so a reader goes by name; an optional is its value or
 * `none`; anything plain data can't state (a decimal, a function) is `opaque`, which a reader
 * reports as the wrong kind of value.
 *
 * A path names one part of a constant, step by step from its root, so a reader can say which part
 * is wrong and the compiler can point at the code that wrote it.
 */

/** A plain primitive: `none` is `null`. */
type PrimitiveData = null | boolean | string | bigint | number;

/** A constant's value, or a part of one. */
export type ConstantData =
  | { readonly kind: 'primitive'; readonly value: PrimitiveData }
  | { readonly kind: 'struct'; readonly fields: ReadonlyMap<string, ConstantData> }
  | {
      readonly kind: 'variant';
      readonly name: string;
      readonly fields: ReadonlyMap<string, ConstantData>;
    }
  | { readonly kind: 'tuple' | 'array'; readonly elements: readonly ConstantData[] }
  | {
      readonly kind: 'map';
      readonly entries: readonly (readonly [ConstantData, ConstantData])[];
    }
  | { readonly kind: 'opaque' };

/**
 * One step from a value to its part: a struct's field, by name; a variant's, by name and at its
 * position as declared, so a call giving it by position is found too; a map's value at a key, or
 * the key itself; an item.
 */
export type DataStep =
  | { readonly kind: 'field'; readonly name: string }
  | { readonly kind: 'variantField'; readonly name: string; readonly position: number }
  | { readonly kind: 'entry' | 'key'; readonly key: PrimitiveData }
  | { readonly kind: 'item'; readonly index: number };

/** The steps from a constant's root to one of its parts; empty for the constant itself. */
export type DataPath = readonly DataStep[];
