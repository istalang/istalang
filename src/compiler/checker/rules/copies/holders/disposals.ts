/**
 * Where a disposal runs (proposal 25B, rule 6: a release judged as the call `dispose(x)`): the
 * `nodes` grain notes a disposal's opening wherever a value that may reach a disposable is let go
 * (lifetimes/analysis/copy-openings/index.ts), with the other holders of each node let go of there,
 * and this decides, as lowering lets go, whether a holder's last hold of one ends there, so
 * `dispose` may run, and which holders still hold as it does.
 *
 * - **A release** lets go of its values and the held reads it names; one may dispose that may
 *   reach a disposable, by what it holds where the flow knows it (a variable holding a function
 *   value made of nothing disposable reaches none, whatever its type): a variable still lingering
 *   (holder-ends.ts), or a temporary holding its own value (a held read among them), that no other
 *   holder took: a copy of it, or a keep
 *   (keeps.ts: a value made of it, a write of it, a call keeping it), which then disposes it where
 *   it lets go. Neither does where another holder the grain found still holds its node there: a
 *   value of the flow holding on, a loop's cursor, or, for a temporary, state, which holds a read
 *   of it through its short life. One the grain has no longer live was let go of where it ended.
 * - **A returning exit** lets go of the variables lingering to the flow's end, but its result and
 *   the variable it is read from at its name, whose value the caller holds on.
 * - **A write replacing a part** lets go of the part's old value where no value of the flow still
 *   holds it, and **a reassignment** of a variable still lingering of the variable's, never a holder
 *   of the flow.
 * - **Let go together:** what one release or exit lets go of loses its holds at once, before any
 *   disposal runs (runtime `Lifetimes.letGo`), so none of it holds as one runs, nor keeps another
 *   from being disposed.
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { ValueId } from '../../../surface/flow/flow-ir.ts';
import { lettingGoOf } from '../../../surface/flow/releases.ts';
import type { FlowPosition } from '../../../surface/flow/uses.ts';
import type { CopyHolder } from '../../lifetimes/analysis/copy-openings/holders.ts';
import type { CopyOpening } from '../../lifetimes/analysis/copy-openings/index.ts';
import type { SummaryAt } from '../blame.ts';
import type { CopyFlow } from '../flow-facts.ts';
import { originOf } from '../flow-values.ts';
import { keepsByPosition } from '../keeps.ts';

/**
 * Whether a disposal runs at `at`, an operation's position or a returning block's exit's, where
 * `opening` notes what it lets go of and who else holds each
 * (lifetimes/analysis/copy-openings/index.ts).
 */
export function disposesAt(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  {
    opening,
    at,
  }: {
    readonly opening: Extract<CopyOpening, { readonly by: 'disposal' }>;
    readonly at: FlowPosition;
  },
): boolean {
  const operation = operationAt(copy, at);
  switch (operation?.op) {
    case 'write':
      return opening.letGo.every(({ holders }) => !heldElsewhere(copy, at, holders, false));
    case 'copy':
      return copy.lingersBefore(operation.into, at);
    default:
      // A value the grain has no longer live there was let go of already, where it ended.
      return lettingGoAt(copy, at).some((value) => {
        const holders = opening.letGo.find(
          (each) => each.kind === 'value' && each.value === value,
        )?.holders;
        return holders !== undefined && mayDispose(copy, summaryAt, { value, holders, at });
      });
  }
}

/** What a release or a returning exit at `at` lets go of. */
export function lettingGoAt(copy: CopyFlow, at: FlowPosition): readonly ValueId[] {
  const operation = operationAt(copy, at);
  if (operation !== undefined) {
    return operation.op === 'release' ? lettingGoOf(operation) : [];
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
function mayDispose(
  copy: CopyFlow,
  summaryAt: SummaryAt,
  {
    value,
    holders,
    at,
  }: {
    readonly value: ValueId;
    readonly holders: readonly CopyHolder[];
    readonly at: FlowPosition;
  },
): boolean {
  const temporary = copy.flow.values[value]?.kind === 'temporary';
  const holdsOwn = temporary
    ? (copy.lingersBefore(value, at) || !copy.borrows(value)) &&
      !takenOf(copy, summaryAt).has(value)
    : copy.lingersBefore(value, at);
  return holdsOwn && reachesDisposable(copy, value) && !heldElsewhere(copy, at, holders, temporary);
}

/**
 * Whether one of `holders`, the other holders of a node let go of at `at`, still holds it there,
 * being let go of by nothing there: a value of the flow holding on, or a loop's cursor, holding
 * what it iterates while the loop runs; state only for a `temporary`, a read of it through its
 * short life, where a variable's may be replaced there meanwhile.
 */
function heldElsewhere(
  copy: CopyFlow,
  at: FlowPosition,
  holders: readonly CopyHolder[],
  temporary: boolean,
): boolean {
  const lettingGo = lettingGoAt(copy, at);
  return holders.some((holder) =>
    holder.kind === 'kept'
      ? temporary
      : !lettingGo.includes(holder.value) &&
        (copy.lingersBefore(holder.value, at) || copy.holdsAt(holder.value, at)),
  );
}

/** What `value`, a loop's cursor, iterates: the value its `iterate` call was given. */
function iteratedBy(copy: CopyFlow, value: ValueId): ValueId | undefined {
  const origin = originOf(copy, value);
  const [iterated] = origin?.op === 'call' && origin.role === 'iterate' ? origin.arguments : [];
  return iterated?.kind === 'value' ? iterated.value : undefined;
}

/**
 * Whether `value` may reach a disposable, judged by what it holds where the flow knows it, through
 * the copies it came by (`originOf`), and by its type elsewhere: a cursor, holding what it iterates,
 * if that may; a function value, a collection or a tuple the flow made, if a part of it may. A
 * struct, a variant or a handle made is judged by its type, which may be disposable itself.
 */
function reachesDisposable(copy: CopyFlow, value: ValueId): boolean {
  const iterated = iteratedBy(copy, value);
  if (iterated !== undefined) {
    return copy.mayReachDisposable(iterated);
  }
  const made = originOf(copy, value);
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
