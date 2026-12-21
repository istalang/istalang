/**
 * Declaring targets (§4.5): a declaration's, a `for`'s and a comprehension's targets take a value
 * apart (walk/index.ts), and each name they bind is declared with its part's type; a field loop's
 * key and value take apart the pair of its field's name and value, and a parameter's pattern its
 * argument (§6.1). Declarations (constructs/statements/variables.ts), loops
 * (constructs/loops/iteration.ts, constructs/statements/loops.ts) and every body a function's
 * parameters are declared in (its own, its defaults', a lambda's) all declare through here, so a
 * pattern is refused or taken apart alike wherever it binds.
 */

import { typingPattern } from '../../../syntax/expressions/closures/parameters.ts';
import type { Pattern } from '../../../syntax/patterns/index.ts';
import { declaredTargets, type TargetOwner } from '../../../syntax/statements/declared-targets.ts';
import type { NestedParameter } from '../../check.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { Type } from '../../types/type/index.ts';
import { walkTargets } from './walk/index.ts';

/**
 * Takes a value of `type` apart into `owner`'s targets, declaring each name with its part's type.
 */
export function declareTargets(context: BodyContext, owner: TargetOwner, type: Type): void {
  declareTargetsOf(context, owner, declaredTargets(owner), type);
}

/**
 * Takes a value of `type` apart into `targets`, `owner`'s or a part of them, declaring each name
 * with its part's type, as `owner`'s targets.
 */
export function declareTargetsOf(
  context: BodyContext,
  owner: TargetOwner,
  targets: readonly Pattern[],
  type: Type,
): void {
  const typed = owner.kind === 'Parameter' ? typingPattern(owner) : undefined;
  const bindings = walkTargets(context, targets, type, { site: owner, typed });
  for (const { name, type: part } of bindings) {
    context.variables.declare(name, part);
  }
  context.variables.recordTargets(owner, bindings);
}

/**
 * Declares a parameter in the body it is visible in: its name, with the argument's type, and the
 * names its pattern takes apart of the argument (§6.1).
 */
export function declareParameter(
  context: BodyContext,
  parameter: Pick<NestedParameter, 'node' | 'type' | 'passing'>,
): void {
  context.variables.declareParameter(parameter);
  if (parameter.node.pattern !== undefined) {
    declareTargets(context, parameter.node, parameter.type);
  }
}
