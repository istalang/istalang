/**
 * A trait's requirement as a witness is chosen and judged by (declared-witness.ts): a required
 * function's signature, or a required field read as a getter's call, with the parameter saying
 * whose function a witness of it is.
 */

import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { Substitution } from '../../../types/parts/substitution.ts';
import { simpleMark } from '../../../types/type/functions/code-marks.ts';
import { plainValue } from '../../../types/type/functions/passing.ts';
import type { Type } from '../../../types/type/index.ts';
import { isTrait } from '../../../types/type/traits/trait.ts';
import { type Signature, signatureOf } from '../../choosing/choice.ts';
import { selfDefaultOf } from './self-defaults.ts';

/**
 * What a witness is chosen and judged by: a required function's signature
 * (`requiredSignatureOf`), or a required field's read as a getter's call (`fieldGetterSignature`),
 * with the parameter saying whose function a witness is (`owner`, taken exactly; none where no
 * parameter says it).
 */
export type RequiredSignature = Pick<
  Signature,
  'typeParameters' | 'parameters' | 'result' | 'mark'
> & { readonly owner: number | undefined };

/** The required function `declaration` mapped by `substitution`, as a witness is chosen by. */
export function requiredSignatureOf(
  checker: CheckerContext,
  declaration: FunctionDeclaration,
  substitution: Substitution,
): Signature & RequiredSignature {
  const signature = signatureOf(checker, declaration, substitution);
  return { ...signature, owner: ownerSlotOf(checker, declaration) };
}

/**
 * A field a trait requires read as the getter meeting it is called (§8.2): on `self`, by value,
 * giving `fieldType`, an unmarked requirement, since any code reads a field.
 */
export function fieldGetterSignature(self: Type, fieldType: () => Type): RequiredSignature {
  const receiver = { name: undefined, type: self, passing: plainValue, isReceiver: true };
  return {
    owner: 0,
    typeParameters: [],
    parameters: [{ ...receiver, hasDefault: false, rest: undefined }],
    result: fieldType,
    mark: () => simpleMark,
  };
}

/**
 * Which of `declaration`'s parameters says whose function a witness is: the receiver, or else the
 * first declared as the type meeting the trait before its mapping, `Self` or a trait parameter
 * defaulting to it (`Addable<T = Self>`); none where no parameter is either.
 */
function ownerSlotOf(
  checker: CheckerContext,
  declaration: FunctionDeclaration,
): number | undefined {
  const index = signatureOf(checker, declaration).parameters.findIndex(
    ({ type, isReceiver }) =>
      isReceiver ||
      (type.kind === 'parameter' &&
        (isTrait(type.declaration) ||
          (type.declaration.kind === 'TypeBinder' &&
            selfDefaultOf(checker, type.declaration) !== undefined))),
  );
  return index === -1 ? undefined : index;
}
