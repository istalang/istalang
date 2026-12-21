/**
 * Instances (§8.1: generics are compiled per instantiation): what one function-table entry is.
 *
 * - An instance is a declaration with concrete type arguments and the concrete witnesses of its
 *   constraints (§8.2). Its entry takes every parameter, computing those a call leaves out from
 *   their defaults in its prologue (§5.2, §6.1), so a function named as a value of a shorter type
 *   is that entry too; only an extern, which computes nothing, has a second entry computing them
 *   (../tables.ts).
 * - A body is checked once, generically (checker), so lowering one instance reads the body through
 *   its substitution (checker/wiring/body/facts/instantiation.ts), and closes every call it makes
 *   (../../calls/closed-calls.ts). Its defaults are checked apart from its body, in a body of their
 *   own, which its prologue reads (`BodyOwner`).
 * - Two instances are one entry when their key is: the declaration and its arguments' types.
 *   Witnesses are coherent (§8.2), the same for the same types wherever they are found, so the
 *   types decide them.
 * - A lambda or local function (§6.4) is an entry of its own per instance of the top-level
 *   function holding it: it is checked within that body, so it reads the body through the same
 *   substitution, and its key is the instance's plus its node. A lambda in a top-level constant's
 *   value is one entry, owned by the constant, which has no type parameters to substitute.
 */

import type { FunctionInstance } from '../../../checker/surface/calls/witness-closing/index.ts';
import type { ConstantClosureOwner } from '../../../checker/surface/declared/constants/constant-form.ts';
import { isMarkParameter, type MarkLookup } from '../../../checker/types/marks/marks.ts';
import type { FunctionType, Type } from '../../../checker/types/type/index.ts';
import { typeParametersOf } from '../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { ContextConstantDeclaration } from '../../../syntax/declarations/index.ts';
import type { Lambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { FieldLoopHeader } from '../../../syntax/expressions/collections.ts';
import type { Annotation } from '../../../syntax/items.ts';
import type { VariableDeclaration } from '../../../syntax/statements/index.ts';
import type { LoweringChecker } from '../../declared-types.ts';

/** A lambda or local function inside one instance of the top-level function holding it. */
export interface NestedInstance {
  readonly owner: BodyOwner;
  readonly node: Lambda | FunctionDeclaration;
}

/**
 * What a lowered body belongs to: an instance of a function, the defaults of one, which its
 * prologue computes (§6.1), a top-level or context constant's initializer, or an annotation (§5.5);
 * and the passes of the field loops it is lowered inside (§11.2), outermost first,
 * each read as checked.
 */
export type BodyOwner = (
  | { readonly kind: 'function'; readonly instance: FunctionInstance }
  | ConstantClosureOwner
  | { readonly kind: 'contextConstant'; readonly declaration: ContextConstantDeclaration }
) & { readonly passes?: readonly FieldPassStep[] };

export function hasInstance(
  owner: BodyOwner,
): owner is Extract<BodyOwner, { instance: FunctionInstance }> {
  return owner.kind === 'function' || owner.kind === 'defaults';
}

/** The function instance `owner` belongs to: its body's or its defaults'; none for a constant's. */
export function ownerInstance(owner: BodyOwner): FunctionInstance | undefined {
  return hasInstance(owner) ? owner.instance : undefined;
}

/** The node whose body `owner` is: its function's declaration, its constant's, or its annotation. */
export function ownerNode(owner: BodyOwner): FunctionDeclaration | ConstantOwnerNode {
  switch (owner.kind) {
    case 'function':
    case 'defaults':
      return owner.instance.declaration;
    case 'annotation':
      return owner.annotation;
    case 'constant':
    case 'contextConstant':
      return owner.declaration;
    default: {
      const unhandled: never = owner;
      return unhandled;
    }
  }
}

/** A constant's or an annotation's node, which a body of its own belongs to. */
type ConstantOwnerNode = Annotation | VariableDeclaration | ContextConstantDeclaration;

/** A pass of a field loop a body is lowered in (§11.2): the loop's header, and the field it visits. */
export interface FieldPassStep {
  readonly header: FieldLoopHeader;
  readonly field: string;
}

/** The module whose syntax and bindings a lowered body reads. */
export function ownerModule(checker: Pick<LoweringChecker, 'moduleOf'>, owner: BodyOwner) {
  if (owner.kind === 'annotation') {
    return owner.module;
  }
  return checker.moduleOf(hasInstance(owner) ? owner.instance.declaration : owner.declaration);
}

/**
 * The instance of `declaration` that nothing calls in code of a kind, with its `written` type
 * arguments: a start, which a host runs (§17.3), or a conversion's own function. A mark parameter
 * left unwritten takes its written default (`M: Persistence = Never`): a conversion's converter is
 * simple code.
 */
export function rootInstance(
  checker: MarkLookup & Pick<LoweringChecker, 'defaultTypeOf'>,
  declaration: FunctionDeclaration,
  written: readonly Type[] = [],
): FunctionInstance {
  const rest = typeParametersOf(declaration.typeParameters)
    .slice(written.length)
    .filter((parameter) => isMarkParameter(checker, parameter))
    .map((parameter) => checker.defaultTypeOf(parameter));
  return { declaration, typeArguments: [...written, ...rest], witnesses: new Map() };
}

/**
 * A conversion of parts lowering writes an entry for (§8.1), one per pair of types, wherever the
 * pair is met: a value of `from` made to fit `to` as the checker fits them (`converting`), or a
 * function of type `from` wrapped as one of `to`, converting what it takes and gives (`wrapping`).
 * Its pair alone names and places it (functions/fits/), so no site it was met at shows.
 */
export type ConversionEntry =
  | { readonly kind: 'converting'; readonly from: Type; readonly to: Type }
  | { readonly kind: 'wrapping'; readonly from: FunctionType; readonly to: FunctionType };
