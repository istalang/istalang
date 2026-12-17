/**
 * What a type `match`'s cases are told of as a whole (proposal 22, Rule 7):
 *
 * - `case exactly U` with `U` a union never matches: a union subject distributes before any case is
 *   tried, so no member is the union. An error, suggesting `match (T,)`, whose `case (exactly U,):`
 *   matches the union whole. So is a case within a union holding an `infer` beside members binding
 *   nothing, `case infer V | None`, which a member meets only as one of its members.
 * - A case every type meeting it meets an earlier case is unreachable, a warning, as §11.4 warns of
 *   a value `match`'s; met by each member of a union subject, as the subject distributes. Only
 *   cases naming no type parameter and binding no variable are compared: one naming a parameter
 *   may collapse into an earlier one in one instantiation alone, which §11.4 doesn't warn of, and
 *   what a variable binds, implication doesn't read.
 */

import type { ModuleId } from '../../../../../program/module-ids.ts';
import type { AliasDeclaration } from '../../../../../syntax/declarations/type-declarations.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import {
  conditionOf,
  eitherOf,
  variablesOf,
} from '../../../../types/conditions/condition/index.ts';
import { implies } from '../../../../types/conditions/implication.ts';
import { distributedOf } from '../../../../types/conditions/reading/distributed.ts';
import { typesNamedBy } from '../../../../types/conditions/reading/named-types.ts';
import { mentions, mentionsError, openKeysIn } from '../../../../types/parts/type-parts.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import { rootImplying } from '../../../../types/traits/conditions/implying.ts';
import type { Condition } from '../../../../types/type/conditions/conditions.ts';
import { membersOf, type Type } from '../../../../types/type/index.ts';
import type { TypeRules } from '../../../../types/type/type-rules.ts';

/** Reports what `alias`'s type `match` cases are told of as a whole (the banner). */
export function checkTypeCases(
  checker: CheckerContext,
  module: ModuleId,
  alias: AliasDeclaration,
): void {
  const cases = checker.typeMatches.typeMatchOf(alias)?.cases ?? [];
  for (const form of cases) {
    const { span } = form.node.pattern;
    const exact = exactUnionOf(form.pattern);
    if (exact === undefined) {
      const beside = bindingBesideFixed(form.pattern);
      if (beside !== undefined) {
        const text = typeText(beside);
        checker.report(module, checkerDiagnostics.exactlyUnionCase(span, text, 'infer'));
      }
    } else {
      checker.report(module, checkerDiagnostics.exactlyUnionCase(span, typeText(exact)));
    }
  }
  const implying = rootImplying(checker);
  const compared = cases.filter(({ pattern }) => isComparable(pattern));
  for (const [index, form] of compared.entries()) {
    const earlier = compared.slice(0, index).map(({ pattern }) => pattern);
    if (
      earlier.length > 0 &&
      implies(
        memberwise(form.pattern, checker.typeRules),
        eitherOf(earlier, checker.typeRules),
        implying,
      )
    ) {
      checker.report(module, checkerDiagnostics.unreachableTypeCase(form.node.pattern.span));
    }
  }
}

/**
 * `pattern` as the subject's members meet it, a union subject distributing: a `within` union split
 * into an alternative per member, since no member is itself a union, so `case Int | String` after
 * `case Int` and `case String` is unreachable.
 */
function memberwise(pattern: Condition, rules: TypeRules): Condition {
  const split = distributedOf(pattern).flatMap((alternative) => {
    const members = alternative.within === undefined ? [] : membersOf(alternative.within);
    return members.length > 1
      ? members.map((within) => ({ ...alternative, within }))
      : [alternative];
  });
  return eitherOf(
    split.map((alternative) => conditionOf([alternative], rules)),
    rules,
  );
}

/** The union some alternative of `pattern` asks its subject to be exactly; undefined for none. */
function exactUnionOf(pattern: Condition) {
  return pattern.alternatives
    .map(({ exactly }) => exactly)
    .find((type) => type !== undefined && membersOf(type).length > 1);
}

/**
 * The union a case `within` holds an `infer` beside members binding nothing, `infer V | None`;
 * undefined for another pattern. A union subject distributes, so a member meets it as one of its
 * members, never as the union it is written as (§4.6, the banner).
 */
function bindingBesideFixed(pattern: Condition): Type | undefined {
  const keys = variablesOf(pattern).map(({ variable }) => variable);
  const [only, ...others] = pattern.alternatives;
  const union = only === undefined || others.length > 0 || 'rest' in only ? undefined : only.within;
  const binds = (union === undefined ? [] : membersOf(union)).map((member) =>
    keys.some((key) => mentions(member, key)),
  );
  return binds.includes(true) && binds.includes(false) ? union : undefined;
}

/**
 * Whether `pattern` names no type parameter and binds no variable (the banner), and is no mistake:
 * a part reported reads as within the error type, and covers nothing (§11.4).
 */
function isComparable(pattern: Condition): boolean {
  return (
    variablesOf(pattern).length === 0 &&
    typesNamedBy(pattern).every((type) => openKeysIn(type).length === 0 && !mentionsError(type))
  );
}
