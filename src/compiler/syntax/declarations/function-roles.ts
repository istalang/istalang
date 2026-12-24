/**
 * The role a top-level function plays, read off what is written, so the binder, the checker,
 * lowering and the compiler read one rule:
 * - Methods (§6.2): a function whose first parameter is `self` takes its receiver there. A variant
 *   constructor's field named `self` is a parameter like any other, and telling a constructor apart
 *   takes field-defaults.ts, so this file stands apart from functions.ts. A getter is a method read
 *   as a field, whose shape a read decides (§5.2).
 * - Starts: a top-level function as the rule of what a host may start reads it
 *   (foundation/language/starts.ts). An extern is the only top-level function with no body; one the
 *   parser found none for is an error, which nothing past checking sees.
 */

import type { PrimitiveName } from '../../../foundation/language/primitives.ts';
import {
  isMainShaped,
  type MainShape,
  type StartShape,
} from '../../../foundation/language/starts.ts';
import {
  entryFunction,
  receiverParameter,
  wellKnown,
} from '../../../foundation/language/well-known/index.ts';
import { type Parameter, writtenByReference } from '../expressions/closures/parameters.ts';
import type { Block } from '../statements/index.ts';
import { awaits } from '../tokens/words/qualifiers.ts';
import { namedTypeText, unparenthesizedType } from '../types/readings.ts';
import { typeParametersOf } from './binders.ts';
import { isFieldsFunction } from './field-defaults.ts';
import type { FunctionDeclaration } from './functions.ts';

/**
 * What the rule reads of `declaration` itself, whatever its types say: whether its module's tree
 * holds a body for it (`bodyOf`, the tree's or the checker's input of it), which neither an extern
 * nor an alias (`@AliasFor`) has. Lowering reads the rest off its types
 * (lowering/synthesized/boundary/starts/starts.ts).
 */
export function declaredStartShapeOf(
  declaration: FunctionDeclaration,
  bodyOf: (declaration: FunctionDeclaration) => Block | undefined,
): Pick<StartShape, 'hasBody'> {
  return { hasBody: bodyOf(declaration) !== undefined };
}

/**
 * Whether `declaration` has type parameters, written or a mark's implicit one: a host starts it at
 * an instance it names, and it is no `main`.
 */
export function declaresTypeParameters(declaration: FunctionDeclaration): boolean {
  return typeParametersOf(declaration.typeParameters).length > 0;
}

/**
 * What the rule reads of `declaration`, a top-level function, as written: what finds `main`
 * before anything is checked. So its arguments' type is the one spelled `Array<String>`, not one an
 * alias names.
 */
function mainShapeOf(
  declaration: FunctionDeclaration,
  bodyOf: (declaration: FunctionDeclaration) => Block | undefined,
): MainShape {
  return {
    ...declaredStartShapeOf(declaration, bodyOf),
    parameters: declaration.parameters.map((parameter) => ({
      reference: parameter.kind === 'Parameter' && writtenByReference(parameter),
      takesTexts: parameter.kind === 'Parameter' && !parameter.isRest && writesTexts(parameter),
    })),
    awaits: awaits(declaration.qualifiers),
    isIsta: declaration.qualifiers.kind === 'ista',
  };
}

const text: PrimitiveName = 'String';

/** Whether `parameter` is written an `Array<String>`. */
function writesTexts({ type }: Parameter): boolean {
  const written = type === undefined ? undefined : unparenthesizedType(type);
  const [item, ...others] = written?.kind === 'NamedType' ? written.typeArguments : [];
  return (
    written?.kind === 'NamedType' &&
    namedTypeText(written) === wellKnown.array.name &&
    others.length === 0 &&
    item?.kind === 'NamedType' &&
    namedTypeText(item) === text
  );
}

/**
 * Whether `declaration`, a top-level function of the entry module, whose bodies `bodyOf` reads, is
 * the program's `main`.
 */
export function isMain(
  declaration: FunctionDeclaration,
  bodyOf: (declaration: FunctionDeclaration) => Block | undefined,
): boolean {
  return (
    declaration.name.text === entryFunction &&
    !declaresTypeParameters(declaration) &&
    isMainShaped(mainShapeOf(declaration, bodyOf))
  );
}

/**
 * Whether `getter`, declared `fn get`, reads as a field is (§5.2): it takes nothing beyond `self`,
 * by value (`&T` is only ever written), not collected, and isn't async, since a read passes it
 * nothing else and gives a value, not a future. One declared otherwise is refused (5223) and is no
 * member of anything.
 */
export function readsAsGetter(getter: FunctionDeclaration): boolean {
  const [self, ...others] = getter.parameters;
  return (
    isMethod(getter) &&
    others.length === 0 &&
    self?.kind === 'Parameter' &&
    !writtenByReference(self) &&
    !self.isRest &&
    !awaits(getter.qualifiers)
  );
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
