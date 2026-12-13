/**
 * What the analysis's state knows at a point (design.md §5.2), each fact beside reach by one row of
 * `stateFields`: empty at the function's start, copied at a block's start, joined where paths
 * meet, and how much it knows, which only grows, so a pass adding nothing to any has settled. A
 * fact listed by hand in any of those would let the fixpoint settle early: never list them.
 *
 * - **Agreeing facts** (`canon`, `callees`, `gives`, `parts`) hold only where every path joined
 *   says them alike, and so does `madeHere`; **origins** (`lends`, `stateReads`, `clones`, `madeOf`,
 *   the `nodes` grain's, ../../grains/nodes.ts) hold where any path says them.
 */

import type { FunctionCall } from '../../../../../surface/calls/resolved-call.ts';
import type { FlowFunction, Place, ValueId } from '../../../../../surface/flow/flow-ir.ts';
import type { Summary } from '../../../summaries/summary.ts';
import type { ResultRelation } from '../../../summaries/summary-items.ts';
import type { NodeId } from '../node-numbering.ts';
import type { ReachState } from '../reach-state.ts';
import { sourcesOf } from '../value-change.ts';
import { type ClonedFrom, clonedFromBoth } from './cloned-from.ts';

/** A closure this body made: its function, what it does, and the nodes it captured. */
export interface MadeClosure {
  readonly kind: 'closure';
  readonly value: ValueId;
  readonly flow: FlowFunction;
  readonly summary: Summary;
  readonly parts: readonly NodeId[];
  readonly isAsync: boolean;
}

/** How a value relates to a node: a call's result to what it was given. */
export interface Given {
  readonly node: NodeId;
  readonly relation: ResultRelation['relation'];
}

/** What a future settles with, as a summary's `GivenValue` says, its inputs bound to nodes. */
export interface Settled {
  readonly relations: readonly Given[];
  readonly reachesItself: boolean;
}

export interface FlowState {
  readonly reach: ReachState;
  readonly canon: Map<ValueId, NodeId>;
  readonly callees: Map<NodeId, KnownFunction>;
  /** The futures whose value is known apart from what they hold. */
  readonly gives: Map<NodeId, Settled>;
  /**
   * The results whose parts are known apart, by part key, as their callee's summary relates each
   * (proposal 25B, S1): a read of such a part relates as it says, not as the whole does.
   */
  readonly parts: Map<NodeId, ReadonlyMap<string, Settled>>;
  /**
   * The places each async call not yet awaited was lent by `&` and opens, by the call's result
   * (../../calls/call-items.ts): its frames may open them at any wait.
   */
  readonly lends: Map<NodeId, FutureLend>;
  /** The values of the flow holding a read of state (../../grains/nodes.ts `nodeOrigins`). */
  readonly stateReads: Set<NodeId>;
  /**
   * The nodes a `clone` gave, or holding what one gave (a copy, a part, a call's result over one,
   * a place it was written into), each with where that came from (../../grains/nodes.ts
   * `nodeOrigins`).
   */
  readonly clones: Map<NodeId, ClonedFrom>;
  /**
   * What each value the flow wrote whole of parts it holds directly was made of: through every
   * copy, and every struct, tuple or variant made of parts, the values written into it
   * (../value-change.ts, ../../operations.ts); absent for a value that is its own source.
   */
  readonly madeOf: Map<NodeId, readonly NodeId[]>;
  /**
   * The values the flow made of nothing it was given, on every path here: an array or a map it
   * made, a copy of one, a struct, tuple or variant made of such (../value-change.ts): a node no
   * input, global or callee had before.
   */
  readonly madeHere: Set<NodeId>;
}

/** The places an async call was lent and opens, and the copies of its future, which end it. */
interface FutureLend {
  readonly futures: ReadonlySet<NodeId>;
  readonly places: readonly Place[];
}

/** A state relating nothing beside `reach`: the function's start. */
export function emptyState(reach: ReachState): FlowState {
  const facts: Partial<Record<keyof StateFacts, unknown>> = {};
  eachField((field) => {
    facts[field] = stateFields[field].empty();
  });
  return { reach, ...(facts as StateFacts) };
}

export function clonedState(state: FlowState): FlowState {
  const facts: Partial<Record<keyof StateFacts, unknown>> = {};
  eachField((field) => {
    facts[field] = (stateFields[field] as StateField<StateFacts[typeof field]>).cloned(
      state[field],
    );
  });
  return { reach: state.reach.clone(), ...(facts as StateFacts) };
}

/** Whether `later`, a pass on from `earlier` at one point, adds nothing to it: states only grow. */
export function isSettled(earlier: FlowState, later: FlowState): boolean {
  let settled = later.reach.size() === earlier.reach.size();
  eachField((field) => {
    const { size } = stateFields[field] as StateField<StateFacts[typeof field]>;
    settled &&= size(later[field]) === size(earlier[field]);
  });
  return settled;
}

/**
 * A function value whose calls the body can tell: a closure it made, a function it named as a
 * value (../../calls/callbacks/invocations.ts), or a cursor a native
 * `iterate` gives, which holds what it iterates (`iterated`), each of its calls giving an item of
 * that.
 */
type KnownFunction =
  | MadeClosure
  | { readonly kind: 'parameter'; readonly index: number }
  | { readonly kind: 'function'; readonly call: FunctionCall }
  | { readonly kind: 'items'; readonly iterated: readonly NodeId[] };

/** The state facts beside reach, each as `stateFields` keeps it. */
type StateFacts = Omit<FlowState, 'reach'>;

/**
 * How a state keeps one of its facts beside reach: empty at the function's start, copied at a
 * block's start, joined where paths meet (`into` a copy of one side, `other` the other), and how
 * much it knows, which only grows along a path's joins, so a pass adding nothing has settled.
 */
interface StateField<Fact> {
  readonly empty: () => Fact;
  readonly cloned: (fact: Fact) => Fact;
  readonly join: (into: Fact, other: Fact) => void;
  readonly size: (fact: Fact) => number;
}

/** A map whose entries hold only where every path joined says them alike. */
function agreeingMap<Key, Value>(
  same: (first: Value, second: Value) => boolean,
): StateField<Map<Key, Value>> {
  return {
    empty: () => new Map(),
    cloned: (fact) => new Map(fact),
    join: (into, other) => {
      for (const [key, value] of into) {
        const found = other.get(key);
        if (found === undefined || !same(value, found)) {
          into.delete(key);
        }
      }
    },
    size: (fact) => fact.size,
  };
}

/** A map whose entries any path joined may say, each a collection of what each says (`union`). */
function unionMap<Key, Value>(
  union: (first: Value | undefined, second: Value, key: Key) => Value,
  count: (value: Value) => number,
): StateField<Map<Key, Value>> {
  return {
    empty: () => new Map(),
    cloned: (fact) => new Map(fact),
    join: (into, other) => {
      for (const [key, value] of other) {
        into.set(key, union(into.get(key), value, key));
      }
    },
    size: (fact) => [...fact.values()].reduce((sum, value) => sum + count(value), 0),
  };
}

/** Each fact of a state beside reach (the banner): never list them by hand. */
const stateFields: {
  readonly [Field in keyof StateFacts]: StateField<StateFacts[Field]>;
} = {
  canon: agreeingMap(Object.is),
  callees: agreeingMap(sameKnown),
  gives: agreeingMap(sameSettled),
  parts: agreeingMap(sameParts),
  lends: unionMap(
    (found, lend) =>
      found === undefined
        ? lend
        : {
            futures: new Set([...found.futures, ...lend.futures]),
            places: [...new Set([...found.places, ...lend.places])],
          },
    ({ futures, places }) => futures.size + places.length,
  ),
  stateReads: {
    empty: () => new Set(),
    cloned: (fact) => new Set(fact),
    join: (into, other) => {
      for (const each of other) {
        into.add(each);
      }
    },
    size: (fact) => fact.size,
  },
  madeHere: {
    empty: () => new Set(),
    cloned: (fact) => new Set(fact),
    join: (into, other) => {
      for (const each of into) {
        if (!other.has(each)) {
          into.delete(each);
        }
      }
    },
    size: (fact) => fact.size,
  },
  clones: unionMap(
    (found, cloned) => clonedFromBoth(found, cloned),
    (cloned) => [...cloned.values()].reduce((sum, via) => sum + 1 + via.size, 0),
  ),
  // A value absent on one side is its own source there.
  madeOf: {
    empty: () => new Map(),
    cloned: (fact) => new Map(fact),
    join: (into, other) => {
      for (const value of new Set([...into.keys(), ...other.keys()])) {
        const sources = [
          ...sourcesOf({ madeOf: into }, value),
          ...sourcesOf({ madeOf: other }, value),
        ];
        into.set(value, [...new Set(sources)]);
      }
    },
    size: (fact) => [...fact.values()].reduce((sum, sources) => sum + sources.length, 0),
  },
};

/** Applies `each` to every fact field of a state. */
function eachField(each: <Field extends keyof StateFacts>(field: Field) => void): void {
  for (const field of Object.keys(stateFields) as (keyof StateFacts)[]) {
    each(field);
  }
}

function sameParts(
  first: ReadonlyMap<string, Settled>,
  second: ReadonlyMap<string, Settled>,
): boolean {
  return (
    first.size === second.size &&
    [...first].every(([key, settled]) => {
      const other = second.get(key);
      return other !== undefined && sameSettled(settled, other);
    })
  );
}

function sameSettled(first: Settled, second: Settled): boolean {
  return (
    first.reachesItself === second.reachesItself &&
    first.relations.length === second.relations.length &&
    first.relations.every(
      (each, index) =>
        each.node === second.relations[index]?.node &&
        each.relation === second.relations[index]?.relation,
    )
  );
}

/** Whether two known functions are one: one closure made, or the items of one value. */
function sameKnown(first: KnownFunction, second: KnownFunction): boolean {
  if (first.kind === 'closure') {
    return second.kind === 'closure' && first.flow === second.flow && first.value === second.value;
  }
  if (first.kind === 'parameter') {
    return second.kind === 'parameter' && first.index === second.index;
  }
  if (first.kind === 'function') {
    return second.kind === 'function' && first.call === second.call;
  }
  return (
    second.kind === 'items' &&
    first.iterated.length === second.iterated.length &&
    first.iterated.every((node, index) => node === second.iterated[index])
  );
}

/** Joins `other`, a state where another path meets, into `into`, a copy of one. */
export function joinFacts(into: FlowState, other: FlowState): void {
  into.reach.join(other.reach);
  eachField((field) => {
    (stateFields[field] as StateField<StateFacts[typeof field]>).join(into[field], other[field]);
  });
}
