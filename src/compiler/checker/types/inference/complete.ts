/**
 * Finishing inference (§8.1): each parameter settled by the one policy (settling/settle.ts), its
 * default read with what is settled before it. The first parameter left unsettled, or one whose
 * bounds disagreed, can't be inferred; calls and literals report it alike.
 */

import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { type Substitution, substitute } from '../parts/substitution.ts';
import type { Condition } from '../type/conditions/conditions.ts';
import type { OpenKey, Type } from '../type/index.ts';
import { errorType } from '../type/primitives.ts';
import { writtenDefaultArgument } from '../written/type-arguments.ts';
import type { Inference } from './infer.ts';
import type { Settling } from './settling/settle.ts';

export type Completion =
  | {
      readonly kind: 'complete';
      readonly typeArguments: readonly Type[];
      readonly substitution: Substitution;
    }
  | { readonly kind: 'open'; readonly parameter: TypeBinder };

/**
 * Whether a type may stand for a parameter, its constraints met; a declaration's parameters admit
 * anything unless the caller can say (rule 2 of settling/settle.ts asks it).
 */
export type Admits = (parameter: TypeBinder, type: Type) => boolean;

const admitsAll: Admits = () => true;

/** How a declaration's `parameters` settle: by what `admits`, and their defaults. */
export function settlingOf(
  checker: CheckerContext,
  parameters: readonly TypeBinder[],
  admits: Admits = admitsAll,
): Settling {
  const byKey = new Map<OpenKey, TypeBinder>(parameters.map((parameter) => [parameter, parameter]));
  return {
    admits: (key, type) => {
      const parameter = byKey.get(key);
      return parameter === undefined || admits(parameter, type);
    },
    defaultOf: (key, found) => {
      const parameter = byKey.get(key);
      return parameter === undefined
        ? undefined
        : writtenDefaultArgument(checker, parameter, found);
    },
  };
}

/**
 * `inference` for `parameters`, settled as `settling` says; the type argument of each a constraint
 * chooses witnesses for now through its `chosenNow` too (`settledWhereConstrained`).
 */
export function completeInference(
  checker: CheckerContext,
  parameters: readonly TypeBinder[],
  inference: Inference,
  settling: Settling,
): Completion {
  const settled = inference.settle(parameters, settling);
  const open = parameters.find(
    (parameter) => !settled.has(parameter) || inference.conflicts.has(parameter),
  );
  if (open !== undefined) {
    return { kind: 'open', parameter: open };
  }
  const completion = {
    kind: 'complete' as const,
    typeArguments: parameters.map((parameter) =>
      substitute(settled.get(parameter) ?? errorType, settled, checker.typeRules),
    ),
    substitution: settled,
  };
  return settledWhereConstrained(checker, completion, parameters, settling.chosenNow);
}

/** Whether a subject meeting `condition` is asked for witnesses: a trait, or a shape's fields. */
function asksWitnesses(condition: Condition): boolean {
  return condition.alternatives.some(
    ({ traits, shape }) => traits.length > 0 || shape !== undefined,
  );
}

/**
 * `completion` with the type arguments of `parameters` whose conditions choose witnesses now
 * (`asksWitnesses`) settled through `settled` (proposal 21, Rule 2), as a body's use site settles
 * what its locals' uses still decide; the rest as they are.
 */
function settledWhereConstrained(
  checker: CheckerContext,
  completion: Extract<Completion, { kind: 'complete' }>,
  parameters: readonly TypeBinder[],
  settled: ((type: Type) => Type) | undefined,
): Extract<Completion, { kind: 'complete' }> {
  if (settled === undefined) {
    return completion;
  }
  const constrained = new Set<OpenKey>(
    parameters.filter((parameter) => asksWitnesses(checker.conditionOf(parameter))),
  );
  if (constrained.size === 0) {
    return completion;
  }
  const chosen = (key: OpenKey | undefined, type: Type) =>
    key !== undefined && constrained.has(key) ? settled(type) : type;
  return {
    ...completion,
    typeArguments: completion.typeArguments.map((type, index) => chosen(parameters[index], type)),
    substitution: new Map(
      [...completion.substitution].map(([key, type]) => [key, chosen(key, type)]),
    ),
  };
}
