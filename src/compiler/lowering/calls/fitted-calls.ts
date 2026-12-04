/**
 * A resolved call whose value a site wants as a type of its own. What the callee gives may be only
 * within it: a requirement's witness meets the required result by inclusion (proposal 22, Rule 1),
 * so the call is typed by what its callee gives and converted here, as the checker fits the two,
 * an identity where they are one type. A trait's dispatch entry is the one call converting apart
 * (synthesized/trait-objects.ts), since it awaits between its call and the conversion.
 */

import type { Register } from '../../../definition/operands.ts';
import type { Type } from '../../checker/types/type/index.ts';
import type { CodeContext } from '../context.ts';
import { fittedIn } from '../functions/fits/index.ts';
import { resultOfCall } from './closed-calls.ts';
import { emitFunctionCall, type FunctionCallToEmit } from './emit-call.ts';

/** Writes `toEmit`, converting what its callee gives into `wanted`. */
export function emitFunctionCallInto(
  context: CodeContext,
  toEmit: FunctionCallToEmit,
  wanted: Type,
): Register {
  const register = emitFunctionCall(context, toEmit);
  const gives = resultOfCall(context, toEmit.call);
  return fittedIn(context, { register, type: gives }, wanted, toEmit.span);
}
