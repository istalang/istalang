/**
 * The starts `runtime.keyOf` asks for (§17.3, §19.2): a call of it whose argument is a function
 * named as a value, a top-level function or a static, named directly or through a type parameter,
 * lists that function, at the instance the entry being lowered names, as a start of the build, so
 * `keyOf` finds a key in every build, whatever names its starts.
 *
 * - **At the call, while the worklist runs:** only the call has its argument, and only the entry's
 *   instance knows what a type parameter stands for; the start listed queues its entries as any
 *   other does, so a chain of such starts settles with the worklist.
 * - **A function value known only at run time** (a parameter, a field, a lambda) lists nothing: its
 *   key is found among the starts the build lists, as before.
 * - A function no host can start isn't listed, and its `keyOf` gives none.
 */

import { runtimeModule } from '../../../foundation/language/well-known/index.ts';
import { keyOfFunction } from '../../../foundation/language/well-known/start-keys.ts';
import type { ResolvedCall } from '../../checker/surface/calls/resolved-call.ts';
import type { Argument, FlowFunction, ValueId } from '../../checker/surface/flow/flow-ir.ts';
import { stdModuleId } from '../../program/module-ids.ts';
import type { ClosedCall } from '../calls/closed-calls.ts';
import type { FunctionContext } from '../context.ts';
import { listStart, startableOf } from '../synthesized/boundary/starts.ts';

/** Lists the start a call of `closed`, given `given` in `flow`, asks for when it calls `keyOf`. */
export function listKeyOfStart(
  context: FunctionContext,
  flow: FlowFunction,
  { closed, given }: { readonly closed: ClosedCall; readonly given: readonly Argument[] },
): void {
  if (!callsKeyOf(context, closed)) {
    return;
  }
  const [argument] = given;
  const named = argument?.kind === 'value' ? functionNamedBy(flow, argument.value) : undefined;
  const target = named === undefined ? undefined : context.closed(named);
  if (target === undefined || target.kind === 'dispatch') {
    return;
  }
  const startable = startableOf(context, { kind: 'instance', instance: target.instance });
  if (startable !== undefined) {
    listStart(context, startable);
  }
}

/** Whether `closed` calls the runtime module's `keyOf`. */
function callsKeyOf({ checker }: FunctionContext, closed: ClosedCall): boolean {
  if (closed.kind === 'dispatch') {
    return false;
  }
  const { declaration } = closed.instance;
  return (
    declaration.name.text === keyOfFunction &&
    checker.moduleOf(declaration) === stdModuleId(runtimeModule)
  );
}

/**
 * The function named as a value that `value` is, through the copies passing it on; none for any
 * other, and for a value written more than once, a variable's, whose function only a run knows.
 */
function functionNamedBy(flow: FlowFunction, value: ValueId): ResolvedCall | undefined {
  const writes = flow.blocks.flatMap(({ operations }) =>
    operations.filter((operation) => 'into' in operation && operation.into === value),
  );
  const [only] = writes;
  if (writes.length !== 1 || only === undefined) {
    return undefined;
  }
  if (only.op === 'make') {
    return only.made.kind === 'function' ? only.made.call : undefined;
  }
  return only.op === 'copy' ? functionNamedBy(flow, only.from) : undefined;
}
