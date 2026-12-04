/**
 * The closed type an open one stands within: what a value of it is known to be a value of once each
 * open part is read through its bound (types/conditions/reading/open-bounds.ts), so what a narrowed
 * open type holds or reads compares with a closed one's: a field a literal test rules out
 * (./holders.ts), the value behind a narrowed handle (expressions/access/dereference.ts).
 */

import type { AlgebraRules } from '../../types/algebra/algebra-rules.ts';
import { meetOfAll } from '../../types/algebra/index.ts';
import { openTypeBoundOf } from '../../types/conditions/reading/open-bounds.ts';
import type { Type } from '../../types/type/index.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';

/**
 * The type every value of `type` is a value of, read through the bound of each open part (a meet's
 * parts each): `S["kind"] & "circle"` as `"circle"`, `S & A` under `S: A | B` as `A`.
 */
export function closedOf(type: Type, rules: AlgebraRules & TypeRules): Type {
  const parts = type.kind === 'meet' ? type.parts : [type];
  return meetOfAll(
    parts.map((part) => openTypeBoundOf(part, rules) ?? part),
    rules,
  );
}
