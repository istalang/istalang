/**
 * The role a top-level function plays, read off what is written, so the binder, the checker,
 * lowering and the compiler read one rule:
 * - Methods (§6.2): a function whose first parameter is `self` takes its receiver there. A variant
 *   constructor's field named `self` is a parameter like any other, and telling a constructor apart
 *   takes field-defaults.ts, so this file stands apart from functions.ts.
 * - Starts: a top-level function as the rule of what a host may start reads it
 *   (foundation/language/starts.ts). An extern is the only top-level function with no body; one the
 *   parser found none for is an error, which nothing past checking sees.
 */

import { isMainShaped, type StartShape } from '../../../foundation/language/starts.ts';
import { entryFunction, receiverParameter } from '../../../foundation/language/well-known/index.ts';
import { writtenByReference } from '../expressions/closures/parameters.ts';
import { awaits } from '../tokens/words/qualifiers.ts';
import { typeParametersOf } from './binders.ts';
import { isFieldsFunction } from './field-defaults.ts';
import type { FunctionDeclaration } from './functions.ts';

/**
 * What the rule reads of `declaration` itself, whatever its types say: whether it has a body, is
 * static, is generic. Lowering reads the rest off its types (lowering/synthesized/boundary/starts.ts).
 */
export function declaredStartShapeOf(
  declaration: FunctionDeclaration,
): Pick<StartShape, 'hasBody' | 'isStatic' | 'isGeneric'> {
  return {
    hasBody: !declaration.isExtern,
    isStatic: declaration.owner !== undefined,
    isGeneric: typeParametersOf(declaration.typeParameters).length > 0,
  };
}

/**
 * What the rule reads of `declaration`, a top-level function, as written: what finds `main`
 * before anything is checked.
 */
function startShapeOf(declaration: FunctionDeclaration): StartShape {
  return {
    ...declaredStartShapeOf(declaration),
    parameters: declaration.parameters.map((parameter) => ({
      reference: parameter.kind === 'Parameter' && writtenByReference(parameter),
    })),
    awaits: awaits(declaration.qualifiers),
    isIsta: declaration.qualifiers.kind === 'ista',
  };
}

/** Whether `declaration`, a top-level function of the entry module, is the program's `main`. */
export function isMain(declaration: FunctionDeclaration): boolean {
  return declaration.name.text === entryFunction && isMainShaped(startShapeOf(declaration));
}

/**
 * Whether `declaration` is a method: its first parameter is named `self` (§6.2); a field so named
 * of a variant's constructor is a parameter.
 */
export function isMethod(declaration: FunctionDeclaration): boolean {
  const [first] = declaration.parameters;
  return (
    !isFieldsFunction(declaration) &&
    first?.kind === 'Parameter' &&
    first.name?.text === receiverParameter
  );
}
