/**
 * Where a disposal runs (proposal 25B, rule 6: a release judged as the call `dispose(x)`): the
 * `nodes` grain notes a disposal's opening wherever a value that may reach a disposable is let go
 * (lifetimes/analysis/copy-openings.ts), and this decides, as lowering lets go, whether a holder's
 * last hold of one ends there, so `dispose` may run, and which holders still hold as it does.
 *
 * - **A release** lets go of its values; one may dispose that is a variable still lingering
 *   (holder-ends.ts), or a temporary that may reach a disposable, holding its own value, that no
 *   other holder took: a copy of it, or a keep (keeps.ts: a value made of it, a write of it, a call
 *   keeping it), which then disposes it where it lets go. Neither does if what it was read out of
 *   still holds it: an item (a loop's cursor holds what it iterates), an element, a part, one let
 *   go of after it at the same release, or, for a temporary, a handle's state; a `clone`'s value
 *   shares its argument's node, so what the argument was read out of holds it too.
 * - **A returning exit** lets go of the variables lingering to the flow's end, but its result and
 *   the variable it is read from at its name, whose value the caller holds on.
 * - **A write replacing a part,** whose old value only the place held (the grain notes none where a
 *   value of the flow still holds it), and **a reassignment** of a variable still lingering, let go
 *   of an old value, never a holder of the flow.
 * - **Letting go in turn:** what one release or exit lets go of goes in the reverse of the order
 *   it was declared in (§16), so a value let go there still holds while one declared after it may
 *   dispose, and no longer once none is.
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { ValueId } from '../../../surface/flow/flow-ir.ts';
import type { FlowPosition } from '../../../surface/flow/uses.ts';
import { isHandleType } from '../../../types/properties/handles.ts';
import type { SummaryAt } from '../blame.ts';
import type { CopyFlow } from '../flow-facts.ts';
import { originOf, readOutOf } from '../flow-values.ts';
import { keepsByPosition } from '../keeps.ts';

/** Whether a disposal runs at `at`, an operation's position or a returning block's exit's. */
export function disposesAt(copy: CopyFlow, summaryAt: SummaryAt, at: FlowPosition): boolean {
  const operation = operationAt(copy, at);
  switch (operation?.op) {
    case 'write':
      return true;
    case 'copy':
      return copy.lingersBefore(operation.into, at);
    default:
      return lettingGoAt(copy, at).some((value) => mayDispose(copy, summaryAt, value, at));
  }
}

/**
 * Whether a value let go of at `at` after `holder` (declared after it) may dispose there, so
 * `holder`, let go of there too, still holds as that disposal runs (the banner).
 */
export function disposedAfter(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  holder: ValueId,
  at: FlowPosition,
): boolean {
  return lettingGoAt(copy, at).some(
    (value) => value > holder && mayDispose(copy, summaryAt, value, at),
  );
}

/** What a release or a returning exit at `at` lets go of. */
export function lettingGoAt(copy: CopyFlow, at: FlowPosition): readonly ValueId[] {
  const operation = operationAt(copy, at);
  if (operation !== undefined) {
    return operation.op === 'release' ? operation.values : [];
  }
  // The flow's result, and the variable it is read from at its name, are the caller's past its end.
  const exit = copy.flow.blocks[at.block]?.exit;
  const result = exit?.kind === 'return' ? exit.value : undefined;
  const passed = new Set([result, result === undefined ? undefined : copy.sourceOf(result)]);
  return copy.flow.values.flatMap((_, value) =>
    !passed.has(value) && copy.lingersBefore(value, at) ? [value] : [],
  );
}

/** Whether letting go of `value` at `at` may end the last hold of one reaching a disposable. */
function mayDispose(copy: CopyFlow, summaryAt: SummaryAt, value: ValueId, at: FlowPosition) {
  const holdsOwn =
    copy.lingersBefore(value, at) ||
    (copy.flow.values[value]?.kind === 'temporary' &&
      reachesDisposable(copy, value) &&
      !copy.borrows(value) &&
      !takenOf(copy, summaryAt).has(value));
  return holdsOwn && !heldByWhatItWasReadOutOf(copy, summaryAt, value, at);
}

/**
 * Whether what `value` was read out of still holds it at `at`: an item, an element or a part of a
 * collection still held is no last hold, nor is a temporary read of a handle's state, through its
 * short life; a variable's read of state is, since a write may replace it there meanwhile.
 */
function heldByWhatItWasReadOutOf(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  value: ValueId,
  at: FlowPosition,
): boolean {
  const temporary = copy.flow.values[value]?.kind === 'temporary';
  const lettingGo = lettingGoAt(copy, at);
  return sourcesOf(copy, summaryAt, value).some((source) => {
    const type = copy.flow.values[source]?.type;
    if (type !== undefined && isHandleType(type)) {
      return temporary;
    }
    return (
      copy.lingersBefore(source, at) ||
      copy.holdsAt(source, at) ||
      (lettingGo.includes(source) && source < value) ||
      isCursor(copy, source)
    );
  });
}

/**
 * What `value` was read out of (flow-values.ts `readOutOf`), and for a `clone`'s value, which
 * shares its argument's node, what that argument was read out of too.
 */
function sourcesOf(copy: CopyFlow, summaryAt: SummaryAt, value: ValueId): readonly ValueId[] {
  const origin = copy.fromClone(value) ? originOf(copy, value) : undefined;
  const [cloned] = origin?.op === 'call' ? origin.arguments : [];
  const shared =
    cloned?.kind === 'value' ? [cloned.value, ...readOutOf(copy, summaryAt, cloned.value)] : [];
  return [...readOutOf(copy, summaryAt, value), ...shared];
}

/** Whether `value` is a loop's cursor, holding what it iterates while the loop runs. */
function isCursor(copy: CopyFlow, value: ValueId): boolean {
  return iteratedBy(copy, value) !== undefined;
}

/** What `value`, a loop's cursor, iterates: the value its `iterate` call was given. */
function iteratedBy(copy: CopyFlow, value: ValueId): ValueId | undefined {
  const origin = originOf(copy, value);
  const [iterated] = origin?.op === 'call' && origin.role === 'iterate' ? origin.arguments : [];
  return iterated?.kind === 'value' ? iterated.value : undefined;
}

/**
 * Whether `value` may reach a disposable: a cursor, holding what it iterates, if that may; a
 * function value, a collection or a tuple the flow made, if a part of it may. A struct, a variant
 * or a handle made is judged by its type, which may be disposable itself.
 */
function reachesDisposable(copy: CopyFlow, value: ValueId): boolean {
  const iterated = iteratedBy(copy, value);
  if (iterated !== undefined) {
    return copy.mayReachDisposable(iterated);
  }
  const made = copy.producerOf(value);
  if (made?.op === 'make' && reachesByParts.has(made.made.kind)) {
    return made.parts.some((part) => copy.mayReachDisposable(part));
  }
  return copy.mayReachDisposable(value);
}

/** The kinds of made value that hold nothing but their parts (`reachesDisposable`). */
const reachesByParts = new Set(['closure', 'function', 'array', 'map', 'tuple']);

function operationAt(copy: CopyFlow, { block, index }: FlowPosition) {
  return copy.flow.blocks[block]?.operations[index];
}

const taken = new WeakMap<CopyFlow, ReadonlySet<ValueId>>();

/** The values another holder of `copy`'s flow took: copied out of, or kept (the banner). */
function takenOf(copy: CopyFlow, summaryAt: SummaryAt): ReadonlySet<ValueId> {
  return memo(taken, copy, () => {
    const copied = copy.flow.blocks.flatMap(({ operations }) =>
      operations.flatMap((operation) => (operation.op === 'copy' ? [operation.from] : [])),
    );
    const kept = keepsByPosition(copy, summaryAt).map(({ value }) => value);
    return new Set([...copied, ...kept]);
  });
}
