/**
 * A site's reading of a condition (reading.ts): what it is resolved in, and the questions each site
 * answers its own way, `Self`, an `in` part's union, the variables a case finds, whether an empty
 * condition is reported. `readingIn` gives the reading most sites share, so a site states only how
 * it differs, and a question added here gets one default.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import type { ShapeDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { ConditionPartNode } from '../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { ConditionPart, ConditionStage } from '../../../types/type/conditions/conditions.ts';
import { parameterType, type Type } from '../../../types/type/index.ts';
import type { Trait } from '../../../types/type/traits/trait.ts';

/** How one condition is read: where it is written, and how its types resolve there. */
export interface Reading {
  readonly checker: CheckerContext;
  readonly module: ModuleId;
  readonly stage: ConditionStage;
  /** What a trait's or a shape's `Self` stands for in it. */
  readonly selfOf: (owner: Trait | ShapeDeclaration) => Type;
  readonly resolve: (node: TypeNode) => Type;
  /** The union an `in` part names, as its site reads it. */
  readonly memberUnion: (operand: TypeNode) => Type;
  /** The variables an alternative of `parts` finds, as `variable` parts. */
  readonly variablesOf: (parts: readonly ConditionPartNode[]) => readonly ConditionPart[];
  /**
   * Whether a condition no type meets is reported: everywhere but a mapped entry's key, whose empty
   * union maps no field (§3).
   */
  readonly reportsEmpty: boolean;
}

/** No variables: what every site but a type `match`'s case finds. */
export const noVariables: Reading['variablesOf'] = () => [];

/**
 * A reading in `module` as most sites read: the whole condition, each trait's `Self` its own, types
 * resolved where written and an `in` part's union as they are, no variables, an empty condition
 * reported; `overrides` gives what a site reads otherwise.
 */
export function readingIn(
  checker: CheckerContext,
  module: ModuleId,
  overrides: Partial<Omit<Reading, 'checker' | 'module'>> = {},
): Reading {
  const resolve = overrides.resolve ?? ((node: TypeNode) => checker.resolveType(module, node));
  return {
    stage: 'whole',
    selfOf: parameterType,
    memberUnion: resolve,
    variablesOf: noVariables,
    reportsEmpty: true,
    ...overrides,
    checker,
    module,
    resolve,
  };
}
