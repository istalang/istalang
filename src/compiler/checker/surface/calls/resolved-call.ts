/**
 * What a call resolved to, as the checker hands it to lowering: the calls a body writes, and the
 * ones the language makes for a construct with no call written. A model `check.ts` names, kept
 * apart from the body model because the call model grows with every calling convention.
 */

import type { NameOrigin } from '../../../binder/bindings.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { TypeParameter } from '../../../syntax/declarations/type-parameters.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { RequirementOrigin } from '../../contexts/calls/call-requirements.ts';
import type { Substitution } from '../../types/parts/substitution.ts';
import type { Type } from '../../types/type/index.ts';
import type { Binding } from './call-bindings.ts';

/**
 * What a call resolved to (§8.1, §6.2, §8.2). Generics are compiled per instantiation, so a call
 * carries everything its instantiation is made of; types in it may name the calling function's own
 * type parameters, which each of the caller's instantiations substitutes.
 *
 * - `function`: a declared function, with its type arguments, the function each requirement of
 *   its type parameters' constraints calls (`witnesses`), and where each of its parameters takes
 *   its value from at the call (`binding`, §6.1).
 * - `requirement`: a function a constraint requires, on one of the calling function's own type
 *   parameters, such as `op_add` under `T is Addable`, on an `any` type, or on a union through a trait
 *   it meets (§6). Which function it is depends, for a type parameter, on the caller's
 *   instantiation: the `witnesses` of the call that made it; for an `any` type, on the type of the
 *   value it is called with (§8.3); for a union, on how the union meets the trait: a function
 *   declared for it, or else the function of whichever member the value is.
 */
export type ResolvedCall = FunctionCall | RequirementCall;

/** Candidates preserve the implicit receiver even when the call has too few arguments to resolve. */
export interface CallCandidate {
  /** The executable declaration, or the required function for a trait call. */
  readonly function: FunctionDeclaration;
  /** The alias supplying the labels at this site, when written through one. */
  readonly alias?: FunctionDeclaration;
  readonly receiver?: Expression | undefined;
}

/** Incomplete calls and resolved calls share the same executable target and source spelling. */
export function callCandidate(
  written: FunctionDeclaration,
  target: FunctionDeclaration,
  receiver?: Expression,
): CallCandidate {
  return written === target
    ? { function: target, receiver }
    : { function: target, alias: written, receiver };
}

/** The declaration that supplies the argument labels at a written use. */
export function writtenFunctionOf(call: CallCandidate): FunctionDeclaration {
  return call.alias ?? call.function;
}

/** What every resolved call may carry about how it was written. */
interface WrittenAs extends CallCandidate {
  readonly origins: readonly NameOrigin[];
  /**
   * Which argument each parameter takes; a requirement's, its required function's parameters
   * (§8.2), which a witness's binding then maps onto its own.
   */
  readonly binding: Binding;
}

export interface FunctionCall extends WrittenAs {
  readonly kind: 'function';
  readonly typeArguments: readonly Type[];
  readonly witnesses: Witnesses;
}

export interface RequirementCall extends WrittenAs {
  readonly kind: 'requirement';
  readonly requirement: RequirementOrigin;
  /**
   * What the trait's `Self` and type parameters stand for where it is called (§8.2), which its
   * signature and mark are read through: `Self.Mode fn` is of `W.Mode` called on a `W`.
   */
  readonly substitution: Substitution;
  /** The requirement's own type arguments, when the required function is generic. */
  readonly typeArguments: readonly Type[];
  /** The witnesses of the constraints on those type arguments, as the call meets them. */
  readonly witnesses: Witnesses;
}

/**
 * Per type parameter of a generic callee: for each of its constraints, in order, the call each
 * function of the constraint's trait resolves to, in the trait's order, then the getter meeting
 * each field the trait requires that the type stores none of (§8.2), which code reading the field
 * calls for its caller as it calls the functions.
 */
export type Witnesses = ReadonlyMap<TypeParameter, readonly (readonly ResolvedCall[])[]>;
