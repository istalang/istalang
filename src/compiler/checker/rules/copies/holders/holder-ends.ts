/**
 * Where each holder of a flow lets go (proposal 25B, rule 3's table), the one answer every copy
 * demand reads of whether a value of the flow still holds at a position, agreeing with where
 * lowering lets go (lowering/flow/life-ends.ts):
 *
 * - **Held the whole run:** a plain or `&` parameter, a capture, a global (../flow-facts.ts).
 * - **A temporary** holds from where it is made through its last use, the use at the position
 *   included; a borrowed one holds nothing of its own.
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
 * The lingering ones are forward facts over the flow, joined where paths meet (`runForward`): a
 * holder any path may bring still holding holds.
 *
 * **A disposal** may run where a holder of a value reaching a disposable lets go (proposal 25B,
 * rule 6: "a release, judged as the call `dispose(x)`"): a release of a variable still holding, or
 * of a temporary holding its own value that no other holder took whole (a copy of it, a value made
 * of it), a write replacing a part of such a type (an append replaces none), a reassignment of
 * such a variable still holding, and an exit some such variable outlives, whose block's end is the
 * function's.
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type { FunctionCall } from '../../../surface/calls/resolved-call.ts';
import type {
  FlowFunction,
  Operation,
  OperationOf,
  Place,
  ValueId,
} from '../../../surface/flow/flow-ir.ts';
import { handsOverAt } from '../../../surface/flow/hand-overs.ts';
import type { LifeEnd } from '../../../surface/flow/liveness.ts';
import { type FlowPosition, positionKey, usesOf } from '../../../surface/flow/uses.ts';
import type { Type } from '../../../types/type/index.ts';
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
  /** Where a disposal may run (the banner), at an operation or a block's exit. */
  readonly disposals: readonly Disposal[];
}

/** Where a disposal may run: its position, and the node letting go there. */
export interface Disposal {
  readonly at: FlowPosition;
  readonly site: NodeOf<string>;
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
    disposals: disposalsOf(copy, ends.reachesDisposable, lingering),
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
      if (found?.kind === 'temporary') {
        return !copy.borrows(value) && (usedAt(value, at) || copy.liveAfter(value, at));
      }
      return copy.liveAfter(value, at) || lingering.after(at).has(variableKey(value));
    },
  };
}

/** The async call a value's future came from, through the copies handing it on. */
function futureOf(copy: CopyFlow, value: ValueId): ValueId | undefined {
  const origin = originOf(copy, value);
  return isAsyncCall(origin) ? origin.into : undefined;
}

const variableKey = (variable: ValueId) => `v${variable}`;
const frameKey = (future: ValueId) => `f${future}`;
const isVariableKey = (key: string) => key.startsWith('v');

/** What still holds past its last use around each position, an exit's both after its block's last operation. */
interface Lingering {
  readonly before: (at: FlowPosition) => ReadonlySet<string>;
  readonly after: (at: FlowPosition) => ReadonlySet<string>;
}

/**
 * What still holds past its last use around each position: variables reaching a disposable, and
 * the `mut` and `esc` parameters of such types, until their block's end or a hand-over, frames
 * until their future is awaited alone or dropped.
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
  const lingers = (variable: ValueId) => {
    const found = flow.values[variable];
    return found?.kind === 'variable' && found.type !== undefined && reachesDisposable(found.type);
  };
  const step = (operation: Operation, state: Set<string>) => {
    for (const ended of endedBy(copy, operation)) {
      state.delete(ended);
    }
    if (isAsyncCall(operation)) {
      state.add(frameKey(operation.into));
    }
    if ('into' in operation && lingers(operation.into)) {
      state.add(variableKey(operation.into));
    }
    const at = copy.positionOf(operation);
    for (const variable of at === undefined ? [] : (handedOver.get(positionKey(at)) ?? [])) {
      state.delete(variableKey(variable));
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
  const reaching = runForward(flow, rule, new Set(owned.map(variableKey)));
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

/** Where a disposal may run in `copy`'s flow (the banner). */
function disposalsOf(
  copy: CopyFlow,
  reachesDisposable: (type: Type) => boolean,
  lingering: Lingering,
): readonly Disposal[] {
  const { flow } = copy;
  const reaches = (value: ValueId) => {
    const type = flow.values[value]?.type;
    return type === undefined || reachesDisposable(type);
  };
  const holding = (at: FlowPosition, variable: ValueId) =>
    lingering.before(at).has(variableKey(variable));
  // A temporary another holder took whole lets go of no last hold: that holder disposes it.
  const takers = new Set(
    flow.blocks.flatMap(({ operations }) =>
      operations.flatMap((operation) => {
        if (operation.op === 'copy') {
          return [operation.from];
        }
        return operation.op === 'make' ? operation.parts : [];
      }),
    ),
  );
  const handedOn = (value: ValueId) => takers.has(value);
  const disposes = (operation: Operation, at: FlowPosition): boolean => {
    switch (operation.op) {
      case 'release':
        return operation.values.some(
          (value) =>
            holding(at, value) ||
            (flow.values[value]?.kind === 'temporary' &&
              !copy.borrows(value) &&
              reaches(value) &&
              !handedOn(value)),
        );
      case 'write':
        return !appends(operation.place) && reaches(operation.value);
      case 'copy':
        return holding(at, operation.into);
      default:
        return false;
    }
  };
  return flow.blocks.flatMap(({ operations, exit }, block) => {
    const disposals = operations.flatMap((operation, index): readonly Disposal[] =>
      disposes(operation, { block, index }) ? [{ at: { block, index }, site: operation.site }] : [],
    );
    const end = { block, index: operations.length };
    const outlived = [...lingering.after(end)].some(isVariableKey);
    return exit.kind === 'return' && outlived
      ? [...disposals, { at: end, site: exit.site }]
      : disposals;
  });
}

/** Whether a write into `place` appends to an array's or a `Map`'s items, replacing nothing. */
function appends(place: Place): boolean {
  return place.path.at(-1)?.part.kind === 'item';
}

/** The value `flow` returns at `at`, where `at` is a returning block's exit. */
function returnedAt(flow: FlowFunction, at: FlowPosition): ValueId | undefined {
  const block = flow.blocks[at.block];
  return block !== undefined && at.index === block.operations.length && block.exit.kind === 'return'
    ? block.exit.value
    : undefined;
}

/**
 * What `operation` ends: the variables it lets go of, the frame of the one future it awaits alone,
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
        ...operation.values.map(variableKey),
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
 * variable's life ends after an operation, and hand-overs.ts says it hands its value over there.
 */
function handOvers(
  flow: FlowFunction,
  lifeEnds: ReadonlyMap<ValueId, readonly LifeEnd[]>,
): ReadonlyMap<string, readonly ValueId[]> {
  const found = new Map<string, ValueId[]>();
  for (const [variable, ends] of lifeEnds) {
    for (const end of ends) {
      if (
        end.kind === 'after' &&
        handsOverAt(flow, variable, end.at) &&
        copiesWhole(flow, variable, end.at)
      ) {
        memo(found, positionKey(end.at), () => []).push(variable);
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
