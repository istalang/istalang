/**
 * Handling every variant of a union tagged `_type`, as ista encodes an enum's values and the wire
 * tags its own unions: a table with a function per variant, so a variant left out fails to compile.
 */

/** A union tagged `_type`. */
interface Tagged {
  readonly _type: string;
}

/** A function per variant of `U`, each given its own variant. */
export type ByType<U extends Tagged, R> = {
  readonly [T in U['_type']]: (variant: Extract<U, { readonly _type: T }>) => R;
};

/** What `table` gives for `variant`. */
export const byType = <U extends Tagged, R>(table: ByType<U, R>, variant: U): R =>
  // The table's key is the variant's own tag, so its function takes the variant.
  (table[variant._type as U['_type']] as (variant: U) => R)(variant);
