/**
 * Dispatch on `_type`: a table holds one handler per variant of a tagged union (`satisfies` checks
 * it holds every variant), and `byType` calls the variant's. TypeScript can't correlate a union's
 * tag with the table's entry for it, so the pick is cast here, once, rather than in every table.
 */

import type { ReactNode } from 'react';

interface Tagged {
  readonly _type: string;
}

/** One handler per variant of `U`, each given its variant and the props `P`, giving an `R`. */
export type ByType<U extends Tagged, P, R = ReactNode> = {
  readonly [T in U['_type']]: (value: Extract<U, { readonly _type: T }>, props: P) => R;
};

/** What `value`'s variant's handler in `table` gives for it and `props`. */
export function byType<U extends Tagged, P, R>(table: ByType<U, P, R>, value: U, props: P): R {
  const handle = table[value._type as U['_type']] as (value: U, props: P) => R;
  return handle(value, props);
}
