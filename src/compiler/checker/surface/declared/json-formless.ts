/**
 * Why a kind of type has no JSON form, as every report of one words it: a checker's shortfall
 * (resolution/conformance/shortfalls/wording.ts) and a part an exported constant can't write
 * (lowering's constant export), so the two never word one rule apart.
 */

import type { JsonFormless } from '../../types/type/conditions/shortfalls.ts';

/** What a type of kind `of` lacks to cross as JSON, and why: "a JSON form, which …". */
export function noJsonFormText(of: JsonFormless): string {
  return `a JSON form, ${noJsonFormBecause[of]}`;
}

/** Why a type of each kind has no JSON form, after "a JSON form, ". */
const noJsonFormBecause = {
  function: 'which no function has',
  any: "which no 'any' type has",
  union: 'which a union has only as an optional or as literals',
  handle: 'which no handle has: it stays in its instance',
  host: 'which a host handle has only when a `dispose` makes it a resource',
} as const satisfies Record<JsonFormless, string>;
