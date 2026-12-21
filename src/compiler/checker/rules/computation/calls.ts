/**
 * A call of a function in a computed value (§5.1): judged here, computed by the owner of the walk
 * (`ComputationScope.calls`). An annotation stays call-free (§5.5), so its walk refuses one; a
 * module an app reads as data runs none (§13.2). Otherwise the call runs at build time: only an
 * unmarked callee, and only for a result a value made outside every instance can be, so no shared
 * struct or future. A constant is simple code (§9.1), so the kind rules report a marked callee and a
 * result of live or ista data where they check it; computing reports nothing more. Its arguments are
 * computed as a constructor's are (`boundForms`), and the call is closed where it is written, as
 * lowering would close it; one whose type arguments stay open needs an instantiation compile time
 * doesn't make, so it is refused. Each refusal before a run says why (`CallRefusal`).
 */

import type { Call } from '../../../syntax/expressions/calls/index.ts';
import type { FunctionCall } from '../../surface/calls/resolved-call.ts';
import { type Closing, closedFunctionCall } from '../../surface/calls/witness-closing/index.ts';
import { markOfFunction } from '../../types/marks/function-marks.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import { heldTypes } from '../../types/properties/value-walk.ts';
import { isSimpleMark } from '../../types/type/functions/code-marks.ts';
import { awaitedOf } from '../../types/type/functions/futures.ts';
import type { Type } from '../../types/type/index.ts';
import { boundForms, type FieldComputation } from './constructors.ts';
import { type Outcome, refused, unknown } from './forms.ts';
import type { ComputationScope } from './scope.ts';

/** What computing a call reads of the walk: a constructor's, and how calls close where it runs. */
interface CallComputation extends FieldComputation {
  readonly closing: Closing;
}

/** What `node`, a call of `call`'s function that constructs nothing, computes to (the banner). */
export function functionCall(node: Call, call: FunctionCall, walk: CallComputation): Outcome {
  const { scope } = walk;
  const { calls, checker, body } = scope;
  if (calls.kind === 'refused') {
    return refused(node);
  }
  if (calls.kind === 'data') {
    return refused(node, { kind: 'dataModule' });
  }
  const type = body.typeOf(node);
  if (type === undefined) {
    return unknown;
  }
  const result = body.concrete(type);
  const isSimple =
    isSimpleMark(markOfFunction(checker, call.function)) &&
    isSimpleMark(checker.valueKindsOf(result));
  if (!isSimple) {
    return unknown;
  }
  if (holdsInstanceValue(scope, result)) {
    return refused(node, { kind: 'instanceResult', type: result });
  }
  const bound = boundForms(node, call, walk);
  if (bound.kind !== 'bound') {
    return bound;
  }
  const instance = closedFunctionCall(call, walk.closing, checker);
  if (instance.typeArguments.some((argument) => openKeysIn(argument).length > 0)) {
    return refused(node, { kind: 'openInstance' });
  }
  return calls.run(node, instance, bound.forms);
}

/**
 * Whether a value of `type` may hold what only a running instance holds, at any depth: a future, a
 * shared struct (§5.4).
 */
function holdsInstanceValue({ checker }: ComputationScope, type: Type): boolean {
  return heldTypes(checker, type).some(
    (held) => awaitedOf(checker, held) !== undefined || checker.sharedValueOf(held) !== undefined,
  );
}
