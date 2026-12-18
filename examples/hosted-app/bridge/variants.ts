/**
 * Handling every variant of a union tagged `_type`, as ista encodes an enum's values and the wire
 * tags its own unions: a table with a function per variant, so a variant left out fails to compile.
 * What every function takes besides its variant (`A`, a React view's props, say) is the table's.
 */

/** A union tagged `_type`. */
interface Tagged {
  readonly _type: string;
}

/** A function per variant of `U`, each given its own variant and the table's other arguments `A`. */
export type ByType<U extends Tagged, R, A extends readonly unknown[] = []> = {
  readonly [T in U['_type']]: (variant: Extract<U, { readonly _type: T }>, ...rest: A) => R;
};

/** What `table` gives for `variant`, handed `rest` beside it. */
export const byType = <U extends Tagged, R, A extends readonly unknown[] = []>(
  table: ByType<U, R, A>,
  variant: U,
  ...rest: A
): R =>
  // The table's key is the variant's own tag, so its function takes the variant.
  (table[variant._type as U['_type']] as (variant: U, ...rest: A) => R)(variant, ...rest);
