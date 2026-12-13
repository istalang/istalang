/**
 * Where each holder of a flow lets go (proposal 25B, rule 3's table), the one answer every copy
 * demand reads of whether a value of the flow still holds at a position, agreeing with where
 * lowering lets go (lowering/flow/life-ends.ts):
 *
 * - **Held the whole run:** a plain or `&` parameter, a capture, a global (../flow-facts.ts).
 * - **A temporary** holds from where it is made through its last use, the use at the position
 *   included; a borrowed one holds nothing of its own. A read holding its value whose type may
 *   reach a disposable holds until its construct releases it (§16), a read of a variable at a name
 *   in the release's `namedReads`.
 * - **A variable** holds while it is alive (liveness.ts `liveAfterOf`); one whose type may reach a
 *   disposable, and a `mut` or `esc` parameter of such a type, lets go only at its block's end,
 *   unless its last use hands its value over (hand-overs.ts `handsOverAt`, asked where liveness.ts
 *   `lifeEndsOf` ends it, as lowering asks, of a copy of its whole value, the one lowering moves),
 *   so it holds until one of the two.
 * - **The function's result** holds past the exit returning it: the caller's.
 * - **An async call's frame** holds what the call was given until the future it made is awaited
 *   alone or dropped: a `select` ends only the futures its own cases made, so a future it awaits
 *   beside others may run on, holding its arguments. It is the future's holder (`frameHolds`).
 *
 * What lingers past its last use (variables and held reads reaching a disposable, frames) is a
 * forward fact over the flow, joined where paths meet (`runForward`): a holder any path may bring
 * still holding holds. It is also what says where a disposal may run (disposals.ts): where such a
 * holder lets go, or outlives the flow's end.
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { FunctionCall } from '../../../surface/calls/resolved-call.ts';
import type {
  FlowFunction,
  Operation,
  OperationOf,
  ValueId,
} from '../../../surface/flow/flow-ir.ts';
import { handsOverAt } from '../../../surface/flow/hand-overs.ts';
import type { LifeEnd } from '../../../surface/flow/liveness.ts';
import { type FlowPosition, positionKey, usesOf } from '../../../surface/flow/uses.ts';
import type { Type } from '../../../types/type/index.ts';
import { lettingGoOf } from '../../flow/released.ts';
import { type ForwardRule, runForward } from '../../flow/solve.ts';
import type { CopyFlow } from '../flow-facts.ts';
import { originOf } from '../flow-values.ts';

/** Whether `operation` calls an async function, whose frame holds what it is given (the banner). */
export function isAsyncCall(
  operation: Operation | undefined,
): operation is OperationOf<'call'> & { readonly call: FunctionCall } {
  return (
    operation?.op === 'call' &&
    operation.call.kind === 'function' &&
    operation.call.function.qualifiers.async !== undefined
  );
}

/** Where `copy`'s holders let go (the banner). */
export interface HolderEnds {
  /** Whether `value` holds at `at`. */
  readonly holdsAt: (value: ValueId, at: FlowPosition) => boolean;
  /** Whether `holder`, a variable or a held read, lingers right before `at` (the banner). */
  readonly lingersBefore: (holder: ValueId, at: FlowPosition) => boolean;
}

/** `copy`'s holder ends, `reachesDisposable` saying which variables let go at their block's end. */
export function holderEndsOf(
  copy: CopyFlow,
  ends: {
    readonly reachesDisposable: (type: Type) => boolean;
    readonly lifeEnds: ReadonlyMap<ValueId, readonly LifeEnd[]>;
  },
): HolderEnds {
  const lingering = lingeringAround(copy, ends);
  const usedAt = (value: ValueId, at: FlowPosition) =>
    (usesOf(copy.flow).reads.get(value) ?? []).some((use) => positionKey(use) === positionKey(at));
  return {
    lingersBefore: (holder, at) => lingering.before(at).has(holderKey(holder)),
    holdsAt: (value, at) => {
      const found = copy.flow.values[value];
      if (returnedAt(copy.flow, at) === value) {
        return true;
      }
      const future = futureOf(copy, value);
      if (future !== undefined && lingering.after(at).has(frameKey(future))) {
        return true;
      }
      if (copy.heldThroughout(value)) {
        return true;
      }
      const lingers = lingering.after(at).has(holderKey(value));
      if (found?.kind === 'temporary') {
        return (
          lingers || (!copy.borrows(value) && (usedAt(value, at) || copy.liveAfter(value, at)))
        );
      }
      return copy.liveAfter(value, at) || lingers;
    },
  };
}

/** The async call a value's future came from, through the copies handing it on. */
function futureOf(copy: CopyFlow, value: ValueId): ValueId | undefined {
  const origin = originOf(copy, value);
  return isAsyncCall(origin) ? origin.into : undefined;
}

const holderKey = (holder: ValueId) => `v${holder}`;
const frameKey = (future: ValueId) => `f${future}`;

/** What still holds past its last use around each position, an exit's both after its block's last operation. */
interface Lingering {
  readonly before: (at: FlowPosition) => ReadonlySet<string>;
  readonly after: (at: FlowPosition) => ReadonlySet<string>;
}

/**
 * What still holds past its last use around each position: variables reaching a disposable, and
 * the `mut` and `esc` parameters of such types, until their block's end or a hand-over, held reads
 * reaching one until their construct releases them, frames until their future is awaited alone or
 * dropped.
 */
function lingeringAround(
  copy: CopyFlow,
  {
    reachesDisposable,
    lifeEnds,
  }: {
    readonly reachesDisposable: (type: Type) => boolean;
    readonly lifeEnds: ReadonlyMap<ValueId, readonly LifeEnd[]>;
  },
): Lingering {
  const { flow } = copy;
  const handedOver = handOvers(flow, lifeEnds);
  const before = new Map<string, ReadonlySet<string>>();
  const after = new Map<string, ReadonlySet<string>>();
  const lingers = (holder: ValueId) => {
    const found = flow.values[holder];
    return (
      (found?.kind === 'variable' || copy.heldRead(holder)) &&
      found?.type !== undefined &&
      reachesDisposable(found.type)
    );
  };
  const step = (operation: Operation, state: Set<string>) => {
    for (const ended of endedBy(copy, operation)) {
      state.delete(ended);
    }
    if (isAsyncCall(operation)) {
      state.add(frameKey(operation.into));
    }
    if ('into' in operation && lingers(operation.into)) {
      state.add(holderKey(operation.into));
    }
    const at = copy.positionOf(operation);
    for (const variable of at === undefined ? [] : (handedOver.get(positionKey(at)) ?? [])) {
      state.delete(holderKey(variable));
    }
    return state;
  };
  const rule: ForwardRule<Set<string>> = {
    join: (states) => new Set(states.flatMap((state) => [...state])),
    settled: (earlier, later) => later.size === earlier.size,
    enter: (state) => new Set(state),
    operation: (operation, state) => step(operation, state),
  };
  // A parameter the flow owns is its variable from the start.
  const owned = flow.parameters.filter((value) => !copy.heldThroughout(value) && lingers(value));
  const reaching = runForward(flow, rule, new Set(owned.map(holderKey)));
  flow.blocks.forEach(({ operations }, block) => {
    const entering = reaching[block];
    if (entering === undefined) {
      return;
    }
    const state = new Set(entering);
    operations.forEach((operation, index) => {
      before.set(positionKey({ block, index }), new Set(state));
      step(operation, state);
      after.set(positionKey({ block, index }), new Set(state));
    });
    const exit = positionKey({ block, index: operations.length });
    before.set(exit, state);
    after.set(exit, state);
  });
  const none: ReadonlySet<string> = new Set();
  return {
    before: (at) => before.get(positionKey(at)) ?? none,
    after: (at) => after.get(positionKey(at)) ?? none,
  };
}

/** The value `flow` returns at `at`, where `at` is a returning block's exit. */
function returnedAt(flow: FlowFunction, at: FlowPosition): ValueId | undefined {
  const block = flow.blocks[at.block];
  return block !== undefined && at.index === block.operations.length && block.exit.kind === 'return'
    ? block.exit.value
    : undefined;
}

/**
 * What `operation` ends: the holders it lets go of, the frame of the one future it awaits alone,
 * the frames of futures it drops.
 */
function endedBy(copy: CopyFlow, operation: Operation): readonly string[] {
  const frames = (values: readonly ValueId[]) =>
    values.flatMap((value) => {
      const future = futureOf(copy, value);
      return future === undefined ? [] : [frameKey(future)];
    });
  switch (operation.op) {
    case 'release':
      return [
        ...lettingGoOf(operation).map(holderKey),
        ...(operation.reason === 'drop' ? frames(operation.values) : []),
      ];
    case 'suspend':
      return operation.awaited.length === 1 ? frames(operation.awaited) : [];
    default:
      return [];
  }
}

/**
 * The variables handing their values over right after each position, by `positionKey`: where a
 * holder's life ends after an operation, and hand-overs.ts says it hands its value over there,
 * which only a variable does.
 */
function handOvers(
  flow: FlowFunction,
  lifeEnds: ReadonlyMap<ValueId, readonly LifeEnd[]>,
): ReadonlyMap<string, readonly ValueId[]> {
  const found = new Map<string, ValueId[]>();
  for (const [holder, ends] of lifeEnds) {
    for (const end of ends) {
      if (
        end.kind === 'after' &&
        handsOverAt(flow, holder, end.at) &&
        copiesWhole(flow, holder, end.at)
      ) {
        memo(found, positionKey(end.at), () => []).push(holder);
      }
    }
  }
  return found;
}

/**
 * Whether the operation at `at` hands on `variable`'s whole value, copied out of it with no part
 * read between: only that copy lowering makes a move (`CodeWriter.movedAtLastUse`), so a part
 * read out at its last use leaves the variable holding to its block's end.
 */
function copiesWhole(flow: FlowFunction, variable: ValueId, at: FlowPosition): boolean {
  const operations = flow.blocks[at.block]?.operations ?? [];
  const copied = (value: ValueId, before: number): boolean => {
    if (value === variable) {
      return true;
    }
    const index = operations
      .slice(0, before)
      .findLastIndex((each) => 'into' in each && each.into === value);
    const producer = operations[index];
    return producer?.op === 'copy' && copied(producer.from, index);
  };
  const operation = operations[at.index];
  return operation?.op === 'copy' && copied(operation.from, at.index);
}
