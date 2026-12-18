/**
 * The starts `runtime.keyOf` asks for (§17.3, §19.2): a call of it whose argument is a function
 * named as a value, a top-level function or a static, named directly or through a type parameter,
 * lists that function, at the instance the entry being lowered names, as a start of the build, so
 * `keyOf` finds a key in every build, whatever names its starts.
 *
 * - **At the call, while the worklist runs:** only the call has its argument, and only the entry's
 *   instance knows what a type parameter stands for; the start listed queues its entries as any
 *   other does, so a chain of such starts settles with the worklist.
 * - **A function value known only at run time** (a parameter, a field, a variable, a lambda) lists
 *   nothing: its key is found among the starts the build lists.
 * - Here, beside the call's writing (operations.ts), since it reads the flow: what a value was made
 *   of, through the flow's own record of where each value is written.
 * - A function no host can start isn't listed, and its `keyOf` gives none.
 */

import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { ResolvedCall } from '../../checker/surface/calls/resolved-call.ts';
import type { Argument, ValueId } from '../../checker/surface/flow/flow-ir.ts';
import { usesOf } from '../../checker/surface/flow/uses.ts';
import type { ClosedCall } from '../calls/closed-calls.ts';
import { runtimeFunctionsOf } from '../calls/runtime-functions.ts';
import { listStart, startableOf } from '../synthesized/boundary/starts/starts.ts';
import type { FlowWriter } from './writer.ts';

/** Lists the start a call of `closed`, given `given`, asks for when it calls `keyOf`. */
export function listKeyOfStart(
  writer: FlowWriter,
  { closed, given }: { readonly closed: ClosedCall; readonly given: readonly Argument[] },
): void {
  const { context } = writer;
  const keyOf = runtimeFunctionsOf(context.checker)?.keyOf;
  if (closed.kind === 'dispatch' || keyOf === undefined || closed.instance.declaration !== keyOf) {
    return;
  }
  const [argument] = given;
  const named = argument?.kind === 'value' ? functionNamedBy(writer, argument.value) : undefined;
  const target = named === undefined ? undefined : context.closed(named);
  if (target === undefined || target.kind === 'dispatch') {
    return;
  }
  if (context.checker.isStd(context.module)) {
    // A std entry is kept for later programs unlowered (tables/std/std-reuse.ts), its starts unlisted.
    unreachable('Std code takes no key of a function known at the call.');
  }
  const startable = startableOf(context, { kind: 'instance', instance: target.instance });
  if (startable !== undefined) {
    listStart(context, startable);
  }
}

/**
 * The function named as a value that `value` is, through the temporaries passing it on, each
 * written once (the flow's uses, usesOf); none for any other, and for a variable, whose function
 * only a run knows.
 */
function functionNamedBy(writer: FlowWriter, value: ValueId): ResolvedCall | undefined {
  const { flow } = writer;
  const [only, ...more] = usesOf(flow).writes.get(value) ?? [];
  if (writer.valueOf(value).kind === 'variable' || only === undefined || more.length > 0) {
    return undefined;
  }
  const operation = flow.blocks[only.block]?.operations[only.index];
  if (operation?.op === 'make') {
    return operation.made.kind === 'function' ? operation.made.call : undefined;
  }
  return operation?.op === 'copy' ? functionNamedBy(writer, operation.from) : undefined;
}
