/**
 * `any(A & B)` written as a type (§8.3): a set of constraints, each trait's `Self` its own,
 * standing for the type of the value inside. A value of an `any` type is used through its traits
 * with its own type known only when it runs, so every trait must be object safe
 * (../object-safety.ts), and none may be named twice in one `any(…)`. It is built as every `any`
 * type is (../../algebra/index.ts `anyOf`): a set, a constraint the others imply dropped (§8.3); so
 * a meet of two (`any(Conv<Int>) & any(Conv<String>)`) may hold one trait twice, which no `any(…)`
 * writes.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { anyOf } from '../../algebra/index.ts';
import type { TraitBound, Type } from '../../type/index.ts';
import { errorType } from '../../type/primitives.ts';
import { traitNameOf } from '../../type/traits/trait.ts';
import { objectUnsafety } from '../object-safety.ts';
import { resolveAnyConstraints } from './index.ts';

/**
 * The type `any` followed by `traits` denotes in `module`, their type arguments resolved by
 * `argumentType`; the error type after a report.
 */
export function resolveAnyType(
  checker: CheckerContext,
  module: ModuleId,
  traits: readonly TypeNode[],
  argumentType: (argument: TypeNode) => Type,
): Type {
  const resolved = resolveAnyConstraints(checker, module, traits, argumentType);
  const constraints: TraitBound[] = [];
  for (const [index, constraint] of resolved.entries()) {
    const node = traits[index];
    if (constraint === undefined || node === undefined) {
      return errorType;
    }
    const name = traitNameOf(constraint.trait);
    if (constraints.some((each) => each.trait === constraint.trait)) {
      checker.report(module, checkerDiagnostics.repeatedTrait(node.span, name));
      return errorType;
    }
    const unsafety = objectUnsafety(checker, constraint);
    if (unsafety !== undefined) {
      checker.report(module, checkerDiagnostics.notObjectSafe(node.span, name, unsafety));
      return errorType;
    }
    constraints.push(constraint);
  }
  return anyOf(constraints, checker.typeRules);
}
