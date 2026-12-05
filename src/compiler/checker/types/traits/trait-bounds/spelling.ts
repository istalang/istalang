/**
 * How the checker spells a subject's conditions for a reader (types/text/condition-text.ts
 * `ConditionSpelling`): the implicit `DataKind<"simple">` hidden, since writing nothing means it
 * (proposal 8, Rule 2), and a trait's trailing arguments its declared defaults give for the subject
 * left out (`T: Comparable`), the inverse of filling them in where a trait bound is written
 * (../../written/type-arguments.ts), so the two read one rule.
 */

import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { sameNormalForm } from '../../identity/identity.ts';
import type { ConditionSpelling } from '../../text/condition-text.ts';
import { isSimpleKind } from '../../type/functions/code-kinds.ts';
import type { OpenKey, TraitBound, Type } from '../../type/index.ts';
import { traitParametersOf } from '../../type/traits/trait.ts';
import { isWellKnownTrait } from '../../type/well-known.ts';
import { writtenDefaultArgument } from '../../written/type-arguments.ts';

/** How messages and tools spell the conditions of `subject`. */
export function conditionSpelling(checker: CheckerContext, subject: Type): ConditionSpelling {
  return {
    hidden: (bound) => isSimpleKindBound(checker, bound),
    writtenArguments: (bound) => writtenArgumentsOf(checker, bound, subject),
  };
}

/** `bound`'s arguments, `subject` its `Self`, less the trailing ones its trait's defaults give. */
function writtenArgumentsOf(
  checker: CheckerContext,
  { trait, arguments: typeArguments }: TraitBound,
  subject: Type,
): readonly Type[] {
  const parameters = traitParametersOf(trait);
  // A default reads `Self` and the parameters before its own; the later ones are never read.
  const byParameter = new Map<OpenKey, Type>([[trait, subject]]);
  for (const [index, parameter] of parameters.entries()) {
    const argument = typeArguments[index];
    if (argument !== undefined) {
      byParameter.set(parameter, argument);
    }
  }
  let written = typeArguments.length;
  for (; written > 0; written -= 1) {
    const parameter = parameters[written - 1];
    const argument = typeArguments[written - 1];
    const defaulted = parameter && writtenDefaultArgument(checker, parameter, byParameter);
    if (defaulted === undefined || argument === undefined || !sameNormalForm(defaulted, argument)) {
      break;
    }
  }
  return typeArguments.slice(0, written);
}

/**
 * Whether `traitBound` is `DataKind<"simple">`, an associated type's or a shape entry's
 * bound where none is written.
 */
function isSimpleKindBound(checker: CheckerContext, traitBound: TraitBound): boolean {
  const [marks] = traitBound.arguments;
  return (
    marks !== undefined &&
    isSimpleKind(marks) &&
    isWellKnownTrait(checker, traitBound.trait, wellKnown.dataKind)
  );
}
