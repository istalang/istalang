/**
 * Object safety (§8.3): whether a trait can be met by values whose own type is known only when
 * they run, as an `any` type's values are, so every call through it dispatches on its receiver.
 *
 * - A required function takes `Self` first, its receiver, by value or `&`, and nowhere else: not
 *   in another parameter, which would need a second value of the same unknown type, nor in its
 *   result, whose type no caller could know, nor in its mark (`Self.Mode fn`), which no caller's
 *   code could take.
 * - No required function is static, since there is no value to take the type from.
 * - No required field mentions `Self`.
 *
 * A trait bound is judged as written after `any`, its trait's own `Self` standing for each value's
 * type, so the trait's parameters count as `Self` where its arguments make them so (`C = Self`).
 * Its fields and functions are read through the trait bound as conformance reads them
 * (trait-bounds/index.ts).
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { kindOfFunction } from '../marks/function-kinds.ts';
import { substitute } from '../parts/substitution.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import type { FunctionUnsafety, Unsafety } from '../type/conditions/shortfalls.ts';
import type { TraitBound, Type } from '../type/index.ts';
import { parameterType } from '../type/index.ts';
import { traitBoundSubstitution } from './trait-bounds/index.ts';
import { getterResultFor, requiredFunctionsOf, requirementsOf } from './trait-record.ts';

/**
 * Why `traitBound`, written with its trait's own `Self` (as after `any`), can't be met through
 * values whose type is known only when they run; undefined when it is object safe.
 */
export function objectUnsafety(
  checker: CheckerContext,
  traitBound: TraitBound,
): Unsafety | undefined {
  const { trait } = traitBound;
  const self = parameterType(trait);
  const mentionsSelf = (type: Type) => openKeysIn(type).includes(trait);
  const substitution = traitBoundSubstitution(traitBound, self);
  for (const getter of requirementsOf(checker.traitRecordOf(trait), 'getter')) {
    if (mentionsSelf(getterResultFor(checker, traitBound, getter, self))) {
      return { kind: 'selfField', field: getter.name };
    }
  }
  const reading: SelfReading = {
    isSelf: (type) => {
      const written = substitute(type, substitution, checker.typeRules);
      return written.kind === 'parameter' && written.declaration === trait;
    },
    mentionsSelf: (type) => mentionsSelf(substitute(type, substitution, checker.typeRules)),
  };
  for (const required of requiredFunctionsOf(checker, trait)) {
    const unsafe = functionUnsafety(checker, required, reading);
    if (unsafe !== undefined) {
      return { kind: unsafe, function: required.name.text };
    }
  }
  return undefined;
}

/**
 * How a required function's types read `Self`, its trait's parameters as the trait bound maps them.
 */
interface SelfReading {
  readonly isSelf: (type: Type) => boolean;
  readonly mentionsSelf: (type: Type) => boolean;
}

/** Why the required function `required` can't be called through `any`; undefined when it can. */
function functionUnsafety(
  checker: CheckerContext,
  required: FunctionDeclaration,
  { isSelf, mentionsSelf }: SelfReading,
): FunctionUnsafety | undefined {
  if (required.owner !== undefined) {
    return 'static';
  }
  const [receiver, ...others] = checker.parametersOf(required);
  if (receiver === undefined || !isSelf(receiver.type)) {
    return 'notSelfFirst';
  }
  if (others.some((parameter) => mentionsSelf(parameter.type))) {
    return 'selfAfterReceiver';
  }
  if (mentionsSelf(checker.resultOf(required))) {
    return 'selfResult';
  }
  if (mentionsSelf(kindOfFunction(checker, required))) {
    return 'selfMark';
  }
  return undefined;
}
