/** A fresh item builds in its destination when one is known. An open item or destination is
 * fitted by the enclosing inference scope once it settles (§3.4, §4.5). */
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { Type } from '../../../types/type/index.ts';

export function builtItem(context: BodyContext, value: Expression, guide: Type | undefined): Type {
  const type = context.part(value, guide);
  if (guide === undefined || context.scopes.holds(type) || context.scopes.holds(guide)) {
    return type;
  }
  const producer = context.checker.producerOf(context.module, value, type);
  if (context.checker.fitValue(producer, guide) === undefined) {
    return type;
  }
  context.fit(type, guide, value);
  return guide;
}
