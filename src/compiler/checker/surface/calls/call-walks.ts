/** Walks over the calls a checked body makes: the calls made with a value, the function calls within a node, the types instantiating them. */

import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { Type } from '../../types/type/index.ts';
import type { Binding } from './call-bindings.ts';
import type { FunctionNaming, ImplicitRole } from './call-sites.ts';
import { allWitnessCalls, type FunctionCall, type ResolvedCall } from './resolved-call.ts';

/**
 * A call of a function value as checked (§6.4): which of the value's parameters each argument
 * fills, its pack one rest parameter (§8.1), once its arguments are judged to fill them; none
 * where they don't, which was reported.
 */
export interface ValueCallMade {
  readonly binding: Binding | undefined;
  /** Whether its last argument, a struct spread, fills the callee's context (§6.1), bound apart. */
  readonly fillsContext: boolean;
}

/**
 * A call a body makes, and the node it makes it at; or a function it names as a value, which a
 * closure calls later, and the node naming it.
 */
export type MadeCall =
  | {
      readonly kind: 'call';
      readonly site: NodeOf<string>;
      readonly call: ResolvedCall;
      /** The role the language makes it in, where no call is written for it. */
      readonly role?: ImplicitRole;
    }
  | { readonly kind: 'value'; readonly site: FunctionNaming; readonly call: ResolvedCall };

/**
 * A call a function's code reaches, at any depth (rules/reach/index.ts), and the node making it.
 */
export interface ReachedCall {
  readonly site: NodeOf<string>;
  readonly call: ResolvedCall;
}

/**
 * `call` and every call its witnesses make, at any depth: what code making `call` makes, since a
 * generic callee calls its constraints' witnesses for its caller (proposal 8, Rule 3).
 */
export function callsMadeWith(call: ResolvedCall): readonly ResolvedCall[] {
  return [call, ...allWitnessCalls(call.witnesses).flatMap(callsMadeWith)];
}

/** The calls of declared functions among those code making `call` makes (`callsMadeWith`). */
export function functionCallsWithin(call: ResolvedCall): readonly FunctionCall[] {
  return callsMadeWith(call).filter((each) => each.kind === 'function');
}

/**
 * The types `call` instantiates its function at, whose values the code making it handles (proposal
 * 8, Rule 3): its type arguments, and a requirement's `Self` and its trait's type parameters, which
 * its signature is read through.
 */
export function instantiatingTypesOf(call: ResolvedCall): readonly Type[] {
  return call.kind === 'requirement'
    ? [...call.substitution.values(), ...call.typeArguments]
    : call.typeArguments;
}
