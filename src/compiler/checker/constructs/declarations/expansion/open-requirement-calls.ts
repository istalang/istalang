/**
 * The requirement calls a function leaves its instantiation (functions.ts): those its code reaches
 * whose witness only an instantiation decides, its own and its generic callees', a cycle of callees
 * closed together (foundation/structures/graphs/closed-sets.ts), so no answer depends on which
 * function is asked first.
 */

import { closedSets } from '../../../../../foundation/structures/graphs/closed-sets.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import type { TraitCallOrigin } from '../../../resolution/conformance/union-traits.ts';
import type { FunctionCall, RequirementCall } from '../../../surface/calls/resolved-call.ts';
import {
  closedInside,
  closingIn,
  instanceOf,
} from '../../../surface/calls/witness-closing/index.ts';
import { awaitsInstantiation } from '../../../types/parts/knowing.ts';
import { isGeneric } from './edges.ts';

/**
 * The requirement calls `checker`'s functions' code reaches whose witness only an instantiation
 * decides: each one's own, and those its generic callees reach, closed inside the instance each
 * call makes, that stay open there.
 */
export function openRequirementCalls(checker: CheckerContext) {
  const { typeKeys } = checker;
  return closedSets<CheckerNote, FunctionDeclaration, FunctionCall, OpenCall>(checker.entries, {
    name: 'expansion requirement calls',
    own: (declaration) =>
      checker
        .reachedCalls(declaration)
        .flatMap(({ call }) => (call.kind === 'requirement' && awaitsWitness(call) ? [call] : [])),
    identityOf: checker.typeKeys.identityOf,
    edgesOf: (declaration) =>
      checker
        .reachedCalls(declaration)
        .flatMap(({ call }) =>
          call.kind === 'function' && isGeneric(call.function) ? [call] : [],
        ),
    targetOf: (call) => call.function,
    through: (_caller, call, requirements) => {
      const within = closingIn(instanceOf(call));
      return requirements.flatMap((requirement) => {
        const closed = closedInside(requirement, within, checker);
        return closed.kind === 'requirement' && awaitsWitness(closed) ? [closed] : [];
      });
    },
    keyOf: (call) => openCallKey(typeKeys, call),
  });
}

/** A requirement call whose witness only an instantiation decides (`awaitsWitness`). */
export type OpenCall = RequirementCall & { readonly requirement: TraitCallOrigin };

/** Equal for two open requirement calls alike: one requirement, on one type, at one instance. */
function openCallKey(
  typeKeys: CheckerContext['typeKeys'],
  { requirement, typeArguments }: OpenCall,
) {
  const { kind, member, on, through } = requirement;
  return [
    kind,
    member,
    ...[on, through, ...typeArguments].map((type) => typeKeys.typeKey(type)),
  ].join(' ');
}

/**
 * Whether only an instantiation decides the witness `call` runs: one on a type, computed or a
 * union, not known yet. A type parameter's trait bound has the witness its caller's list chooses
 * (`metEdges`), and one through an `any` is decided where a value is put into it (run-code.ts).
 */
function awaitsWitness(call: RequirementCall): call is OpenCall {
  return call.requirement.kind !== 'traitBound' && awaitsInstantiation(call.requirement.on);
}
