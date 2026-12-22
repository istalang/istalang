/**
 * A function named as a value computed at compile time (§5.1, §6.4): a closure that captures
 * nothing, as a capture-free lambda is, the call its closure makes closed where it is named. A
 * requirement closing to one witness is that witness converted to the requirement's type, as a
 * body's value of it is; one left open dispatches on a value only the runtime has, so it is refused.
 */

import type { MemberAccess } from '../../../syntax/expressions/access/index.ts';
import type { TypeApplication } from '../../../syntax/expressions/calls/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import { closureTypeOf } from '../../resolution/choosing/function-values.ts';
import type { FunctionCall, ResolvedCall } from '../../surface/calls/resolved-call.ts';
import {
  type Closing,
  closedInside,
  dispatchedWitnesses,
  instanceOf,
} from '../../surface/calls/witness-closing/index.ts';
import type { ConstantCode } from '../../surface/declared/constants/constant-form.ts';
import { computed, convertedFunction, type Outcome, refused } from './forms.ts';
import type { ComputationScope } from './scope.ts';

/**
 * A function named as a value (§6.4), closed inside the instance computing it; undefined where
 * the name names no function. A requirement's witness converts to the requirement's type, as a
 * body's value of it does (lowering/flow/operations.ts); a requirement it doesn't close to one
 * function is refused.
 */
export function namedFunction(
  scope: ComputationScope,
  closing: Closing,
  node: Identifier | MemberAccess | TypeApplication,
): Outcome | undefined {
  const named = scope.body.functionValues.get(node);
  if (named === undefined) {
    return undefined;
  }
  const closed = closedInside(named, closing, scope.checker);
  if (named.kind === 'function' && closed.kind === 'function') {
    return computed({ kind: 'function', code: namedCode(closed) });
  }
  const to = scope.body.typeOf(node);
  const witness = closed.kind === 'function' ? closed : soleWitness(closed, scope);
  const converted =
    witness === undefined || to?.kind !== 'function'
      ? undefined
      : convertedFunction(
          {
            form: { kind: 'function', code: namedCode(witness) },
            from: closureTypeOf(scope.checker, {
              instance: instanceOf(witness),
              binding: witness.binding,
            }),
          },
          to,
        );
  return converted === undefined ? refused(node) : computed(converted);
}

/** The code of `call`'s function named as a value: its instance, with what its caller passes. */
function namedCode(call: FunctionCall): ConstantCode {
  return { kind: 'named', instance: instanceOf(call), binding: call.binding };
}

/**
 * The one function a dispatch left by closing runs, where the instance made the type it
 * dispatches on known, as lowering's dispatch runs it (`dispatchedWitnesses`): a meet meeting
 * its trait through its variance. Its value converts to the requirement's type, as the dispatch
 * converts its call; undefined for a dispatch on a value only the runtime has, a union's or an
 * `any` value's.
 */
function soleWitness(closed: ResolvedCall, scope: ComputationScope): FunctionCall | undefined {
  if (closed.kind !== 'requirement') {
    return undefined;
  }
  const [witness, ...others] = dispatchedWitnesses(closed, scope.checker);
  return witness?.kind === 'function' && others.length === 0 ? witness : undefined;
}
