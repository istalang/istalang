/**
 * Downcasts (§8.3): against an `any` value, a struct pattern, or a name referring to a type, tests
 * the value's own type, then matches the rest of the pattern against the value of that type inside.
 * A qualified variant (`Decision.Approved(by)`) tests for its enum, then for the variant, as it
 * would on a value of the enum. What a name downcasts to is
 * types/written/patterns/pattern-types.ts's rule.
 *
 * - A pattern names a type without type arguments, so a generic type can't be downcast to.
 * - A type that doesn't meet the `any` type's constraints is never inside it, so the pattern is
 *   ruled out (§11.3): it never matches.
 * - The types inside an `any` type are an open set, so a downcast covers none of them for
 *   exhaustiveness: a `match` on one needs `case _` (../index.ts).
 */

import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import type { Type } from '../../../../types/type/index.ts';
import { downcastTargetOf } from '../../../../types/written/patterns/pattern-types.ts';
import type { PatternHead } from '../taking/covers.ts';
import type { Reporting } from '../taking/taking.ts';

/**
 * The type `node` names to downcast `from` to, `ruledOut` for one never inside `from`. Undefined
 * after a report, or when its name names nothing or a type in error, reported where it was written
 * or declared.
 */
export function downcastType(
  walk: Reporting,
  { node, name }: PatternHead,
  own: Type,
): Type | 'ruledOut' | undefined {
  const { context } = walk;
  const resolved = name?.binding;
  if (name !== undefined && resolved === undefined) {
    return undefined;
  }
  const target =
    resolved === undefined ? undefined : downcastTargetOf(context.checker, resolved, own);
  switch (target?.kind) {
    case 'type':
      return target.type.kind === 'error' ? undefined : target.type;
    case 'unheld':
      return 'ruledOut';
    case 'generic':
    case 'genericAlias':
      walk.report(checkerDiagnostics.genericDowncast(node.span, target.declaration.name.text));
      return undefined;
    default:
      walk.report(checkerDiagnostics.notDowncast(node.span));
      return undefined;
  }
}
