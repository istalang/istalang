/**
 * Function declaration nodes. A function stays one kind, extern or not, local or top-level, because
 * its signature is the same either way (index.ts).
 */

import { callerParameter } from '../../../foundation/language/well-known/index.ts';
import type { Parameter } from '../expressions/closures/parameters.ts';
import type { Annotatable } from '../items.ts';
import type { Block } from '../statements/index.ts';
import type { Modifiers } from '../tokens/words/modifiers.ts';
import type { FunctionQualifiers } from '../tokens/words/qualifiers.ts';
import type { Identifier, Invalid, NodeOf } from '../tree/node.ts';
import { type AnchoredSpan, spanAcross } from '../tree/positions.ts';
import type { NamedType } from '../types/index.ts';
import type { SignatureTail } from '../types/signatures.ts';
import type { TypeBinder, TypeParameters } from './binders.ts';
import type { Documented, Module } from './index.ts';

/**
 * A function: top-level, local, a trait's requirement, or extern. `owner` is the type a static
 * function is declared on: `Duration` in `fn Duration.zero()`. A getter is declared `fn get name`
 * (§5.2), read as a field.
 */
export interface FunctionDeclaration
  extends NodeOf<'FunctionDeclaration'>,
    Annotatable,
    Documented,
    SignatureTail {
  /** Written `confined`: it writes no input but its parameters and their parts (§6.1). */
  readonly isConfined: boolean;
  readonly isExtern: boolean;
  readonly isGetter: boolean;
  readonly qualifiers: FunctionQualifiers;
  /**
   * The mark its head names instead of writing `live` or `ista` (proposal 8, Rule 3): a mark
   * parameter, `M fn`, or a path to one, `Self.Mode fn`.
   */
  readonly mark: NamedType | undefined;
  readonly owner: Identifier | undefined;
  readonly name: Identifier;
  readonly typeParameters: TypeParameters;
  readonly parameters: readonly (Parameter | Invalid)[];
  /**
   * The parameter `__caller` the parser adds where the body reads it (§6.1): apart from the written
   * ones, so what reads a head as written, or asks for its last parameter, never meets it.
   */
  readonly caller: Parameter | undefined;
}

/**
 * The mark parameter the parser gives an unmarked async head with no type parameters (§9.2), which
 * its `mark` names (`TypeBinder.isImplicit`); undefined for a head without one.
 */
export function implicitMarkOf(
  declaration: Pick<FunctionDeclaration, 'typeParameters'>,
): TypeBinder | undefined {
  return declaration.typeParameters.find(
    (parameter): parameter is TypeBinder => parameter.kind === 'TypeBinder' && parameter.isImplicit,
  );
}

/** The mark `declaration`'s head writes; none where it is implicit (`implicitMarkOf`). */
export function writtenMarkOf(
  declaration: Pick<FunctionDeclaration, 'mark' | 'typeParameters'>,
): NamedType | undefined {
  return implicitMarkOf(declaration) === undefined ? declaration.mark : undefined;
}

/** The modifiers `declaration`'s head writes: its qualifiers, and its `confined` and `extern`. */
export function headModifiers(
  declaration: Pick<FunctionDeclaration, 'isConfined' | 'isExtern' | 'qualifiers'>,
): Modifiers {
  return {
    confined: declaration.isConfined ? 'confined' : undefined,
    extern: declaration.isExtern ? 'extern' : undefined,
    ...declaration.qualifiers,
  };
}

/** The words a function's head spells before its name: `fn`, or `fn get` for a getter (§5.2). */
export function functionWords(declaration: Pick<FunctionDeclaration, 'isGetter'>): string {
  return declaration.isGetter ? 'fn get' : 'fn';
}

/**
 * The text a function nested in a body covers, its header and `body`, which share the body's
 * segment; a function's own span covers its header alone (../tree/positions.ts).
 */
export function nestedFunctionSpan(
  declaration: FunctionDeclaration,
  body: Block | undefined,
): AnchoredSpan {
  return body === undefined ? declaration.span : spanAcross(declaration.span, body.span);
}

/** The top-level functions `module` declares, static ones included. */
export function declaredFunctions(module: Pick<Module, 'items'>): readonly FunctionDeclaration[] {
  return module.items.filter((item) => item.kind === 'FunctionDeclaration');
}

/**
 * Whether `parameter` is a function's `__caller`, the parser's (§6.1): no code may declare the
 * name (binder), so it is only ever that one.
 */
export function isCallerParameter(parameter: Pick<Parameter, 'name'>): boolean {
  return parameter.name?.text === callerParameter;
}
