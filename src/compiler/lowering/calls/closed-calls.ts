/**
 * Closed calls (§8.1, §8.2): what a call the checker resolved inside a generic body targets in one
 * instance (tables/instances/index.ts) of that body, every type concrete. The checker closes it
 * (checker/surface/calls/witness-closing/index.ts); this module says which entry a closed call
 * runs.
 *
 * - A requirement on an `any` value, or a call through a union's trait (§8.2), stays a dispatch on
 *   the value's own type (`Dispatch`), which ../synthesized/trait-objects.ts writes once the
 *   program is reached.
 * - A closed call runs its function's entry with the call's binding, which computes the parameters
 *   the call leaves out (§6.1). A function named as a value is bound as its type calls it, by
 *   position, so its entry takes the arguments as passed, those after them absent (`leavesOut`).
 */

import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { SignatureParameter } from '../../checker/check.ts';
import type { CheckedBody } from '../../checker/surface/body/checked-body.ts';
import type { Binding } from '../../checker/surface/calls/call-bindings.ts';
import type {
  FunctionCall,
  ResolvedCall,
  Witnesses,
} from '../../checker/surface/calls/resolved-call.ts';
import {
  type Closer,
  type Closing,
  closedFunctionCall,
  closedInside,
  closingIn,
  type FunctionInstance,
  instanceOf,
  substitutionOf,
} from '../../checker/surface/calls/witness-closing/index.ts';
import type { ContextParameter } from '../../checker/surface/declared/parameters.ts';
import type { Substitution } from '../../checker/types/parts/substitution.ts';
import { traitAsAny } from '../../checker/types/parts/substitution.ts';
import { typeText } from '../../checker/types/text/type-text.ts';
import type { AnyType, Type } from '../../checker/types/type/index.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type { Lowering } from '../context.ts';
import type { DeclaredTypes, LoweringChecker } from '../declared-types.ts';
import { type BodyOwner, ownerInstance } from '../tables/instances/index.ts';

/**
 * `resolved`, a call made inside `body`, which `owner` owns, closed there as `program` says: its
 * types read through the body's substitution, its witnesses the owner's instance's.
 */
export function closeCallWithin(
  resolved: ResolvedCall,
  { body, owner }: { readonly body: CheckedBody; readonly owner: BodyOwner },
  program: Closer,
): ClosedCall {
  const closing: Closing = {
    substitution: body.substitution,
    witnesses: ownerInstance(owner)?.witnesses ?? new Map(),
  };
  return closedCall(closedInside(resolved, closing, program));
}

/**
 * Whether a function value naming `call`'s function leaves parameters out (§6.4): its type passes
 * fewer than the function takes, the rest left to their defaults and an array's rest empty, which
 * its entry computes from nothing passed.
 */
export function leavesOut(declared: DeclaredTypes, call: ClosedFunctionCall): boolean {
  const { parameters } = declared.writtenSignatureOf(call.instance.declaration);
  return call.binding.some(
    (source, index) =>
      source.kind === 'default' ||
      (source.kind === 'rest' &&
        source.items.length === 0 &&
        parameters[index]?.rest?.kind === 'array'),
  );
}

/**
 * What a call closed inside an instance targets, every type in it concrete: a function's own
 * entry, with which argument each of its parameters takes (§6.1), or a dispatch on the own type of
 * the `any` value it is called with, which passes every argument by position (§8.3).
 */
export type ClosedCall =
  | ClosedFunctionCall
  | { readonly kind: 'dispatch'; readonly dispatch: Dispatch; readonly binding: Binding };

/** The function `called` runs: its instance's declaration, or the required one a dispatch runs. */
function calledDeclaration(called: ClosedCall): FunctionDeclaration {
  return called.kind === 'dispatch' ? called.dispatch.required : called.instance.declaration;
}

/**
 * The parameters of the function `called` runs, or of the required one a dispatch runs, of the
 * types they take in its instance: its `written` ones, and its `__context`, where it takes one.
 */
export function calledParameters(
  { checker, tables }: Lowering,
  called: ClosedCall,
): {
  readonly written: readonly SignatureParameter[];
  readonly context: ContextParameter | undefined;
} {
  const declaration = calledDeclaration(called);
  const substitution = substitutionOfCall(checker, called);
  return {
    written: tables.declared.parametersOf(declaration, substitution),
    context: tables.declared.contextParameterOf(declaration, substitution),
  };
}

/** What `call` gives, of the type its function's result is in its instance, or its dispatch. */
export function resultOfCall({ checker, tables }: Lowering, call: ClosedCall): Type {
  return tables.declared.resultOf(calledDeclaration(call), substitutionOfCall(checker, call));
}

/** How `call`'s function maps its type parameters: its instance's, or its dispatch's. */
function substitutionOfCall(
  checker: Pick<LoweringChecker, 'traitObjects'>,
  call: ClosedCall,
): Substitution {
  return call.kind === 'function'
    ? substitutionOf(call.instance)
    : dispatchSubstitution(checker, call.dispatch);
}

/**
 * How a dispatch maps its required function's types: the trait's parameters and `Self` as the
 * trait bound it is called through gives them, and the function's own as the call does.
 */
export function dispatchSubstitution(
  checker: Pick<LoweringChecker, 'traitObjects'>,
  { through, on, required, typeArguments }: Dispatch,
): Substitution {
  return checker.traitObjects.callSubstitution(through, on, { required, typeArguments });
}

/** A closed call of a function: its own entry's instance, and the call's binding. */
interface ClosedFunctionCall {
  readonly kind: 'function';
  readonly instance: FunctionInstance;
  readonly binding: Binding;
}

/**
 * A call dispatched on a value's own type: the `member`-th function of the trait of `through`, an
 * `any` type of one trait, with its own type arguments and the witnesses of their trait bounds,
 * every type concrete. The value is of `on`, each of its members called as a value of `through`
 * would be: an `any` type meeting the trait; for a call through a union's trait (§8.2), the union,
 * or the one type an instantiation collapsed it into.
 */
export interface Dispatch {
  readonly on: Type;
  readonly through: AnyType;
  readonly member: number;
  readonly required: FunctionDeclaration;
  readonly typeArguments: readonly Type[];
  readonly witnesses: Witnesses;
}

/** What `resolved` targets, closed inside `within`, as `program` says (`Closer`). */
export function closeCall(
  resolved: ResolvedCall,
  within: FunctionInstance | undefined,
  program: Closer,
): ClosedCall {
  return closedCall(closedInside(resolved, closingIn(within), program));
}

/** What `closed`, a call closed as far as it goes, targets: an instance, or a dispatch. */
function closedCall(closed: ResolvedCall): ClosedCall {
  if (closed.kind === 'function') {
    return { kind: 'function', instance: instanceOf(closed), binding: closed.binding };
  }
  const { function: required, typeArguments, witnesses, binding } = closed;
  const called = { required, typeArguments, witnesses };
  const origin = closed.requirement;
  if (origin.kind === 'members') {
    const { on, through, member } = origin;
    return { kind: 'dispatch', dispatch: { on, through, member, ...called }, binding };
  }
  if (origin.kind === 'computed' || origin.kind === 'keyed') {
    return unreachable(`No witness for ${typeText(origin.on)}; checking should have found one.`);
  }
  const { on, traitBound, member } = origin;
  if (on.kind !== 'any') {
    unreachable(`No witness for '${on.name.text}'; checking should have found one.`);
  }
  const through = traitAsAny(traitBound, on);
  return { kind: 'dispatch', dispatch: { on, through, member, ...called }, binding };
}

/** The instance a call to a function targets, closed inside `within`. */
export function closeFunctionCall(
  call: FunctionCall,
  within: FunctionInstance | undefined,
  program: Closer,
): FunctionInstance {
  return closedFunctionCall(call, closingIn(within), program);
}

/**
 * The call a function meeting the requirement `dispatch` names makes when called through it,
 * closed inside the requirement's own instance, whose type arguments and witnesses `dispatch` has.
 */
export function closeWitness(
  witness: ResolvedCall,
  dispatch: Dispatch,
  program: Closer,
): ClosedCall {
  const { required: declaration, typeArguments, witnesses } = dispatch;
  return closeCall(witness, { declaration, typeArguments, witnesses }, program);
}
