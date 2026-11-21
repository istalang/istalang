/**
 * Downcasts (§8.3): against an `any` value, a struct pattern, or a name referring to a type, tests
 * the value's own type, then matches the rest of the pattern against the value of that type inside.
 * A qualified variant (`Decision.Approved(by)`) tests for its enum, then for the variant, as it
 * would on a value of the enum. What a name downcasts to is types/written/pattern-types.ts's rule.
 *
 * - A pattern names a type without type arguments, so a generic type can't be downcast to.
 * - A type that doesn't meet the `any` type's constraints is never inside it, so the pattern is
 *   ruled out (§11.3): it never matches.
 * - The types inside an `any` type are an open set, so a downcast covers none of them for
 *   exhaustiveness: a `match` on one needs `case _` (../index.ts).
 */

import {
  type NamePattern,
  patternHead,
  type StructPattern,
  type VariantCallPattern,
} from '../../../../../syntax/patterns.ts';
import { lastName } from '../../../../../syntax/tree/node.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import type { PatternTest } from '../../../../surface/checked-pattern.ts';
import type { AnyType, Type } from '../../../../types/type/index.ts';
import { downcastTargetOf } from '../../../../types/written/pattern-types.ts';
import type { ValuePart } from '../parts.ts';
import type { Reporting } from '../taking.ts';

/** A downcast: its test, and the type of the value inside it matches the rest of the pattern against. */
interface Downcast {
  readonly test: PatternTest;
  readonly to: Type;
}

/**
 * The downcast `node` makes of a part of the `any` type `from`: `ruledOut` for a type never inside
 * it; undefined when it names no type to downcast to.
 */
export function downcastOf(
  walk: Reporting,
  node: StructPattern | VariantCallPattern | NamePattern,
  {
    from,
    own,
    path,
  }: { readonly from: AnyType; readonly own: Type; readonly path: ValuePart['path'] },
): Downcast | 'ruledOut' | undefined {
  const to = namedTypeOf(walk, node, own);
  return to === undefined || to === 'ruledOut'
    ? to
    : { test: { kind: 'downcast', path, from, to }, to };
}

/**
 * The type `node` names to downcast `from` to, `ruledOut` for one never inside `from`. Undefined
 * after a report, or when its name names nothing or a type in error, reported where it was written
 * or declared.
 */
function namedTypeOf(
  walk: Reporting,
  node: StructPattern | VariantCallPattern | NamePattern,
  own: Type,
): Type | 'ruledOut' | undefined {
  const { context } = walk;
  const path = patternHead(node)?.path;
  const name = path === undefined ? undefined : lastName(path);
  const entity = name === undefined ? undefined : context.entityOf(name);
  if (name !== undefined && entity === undefined) {
    return undefined;
  }
  const target = entity === undefined ? undefined : downcastTargetOf(context.checker, entity, own);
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
