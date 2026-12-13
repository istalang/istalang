/**
 * What a call gives its callee's inputs (calls/calls.ts applies a summary over them): the nodes
 * each argument is, by the callee's parameters.
 *
 * - **Arguments bind by parameter** (`Binding`): a rest parameter takes each item; a default is a
 *   value of the call's own (calls/given.ts, `withDefaults`).
 * - **An argument by `&`** is its place: its value stands for the parameter, and a write through it
 *   lands in what owns the place (places.ts).
 * - **A temporary naming a variable or a path** binds as that, so what the callee is given stays
 *   named past the statement making the call.
 * - **A global the callee names** binds to the caller's own node for it, given as it was, so the
 *   caller's summary names it in turn; so does what a watching handle may give.
 */

import { argumentsOf } from '../../../../surface/calls/call-bindings.ts';
import type { FunctionCall } from '../../../../surface/calls/resolved-call.ts';
import type { Argument, Place } from '../../../../surface/flow/flow-ir.ts';
import { type Input, inputKey } from '../../input.ts';
import type { BodyAnalysis } from '../body.ts';
import { capturedBindings } from '../captures.ts';
import type { FlowState, MadeClosure } from './flow-state/facts.ts';
import { materialize } from './flow-state/index.ts';
import type { NodeId } from './node-numbering.ts';
import { type Owner, placeTarget } from './places.ts';

/** Where a call is made: the analysis making it, and its state there. */
export interface At {
  readonly analysis: BodyAnalysis;
  readonly state: FlowState;
}

/** What a call gives one of its callee's inputs: the nodes it is, and what owns it if a place. */
export interface Bound {
  readonly nodes: readonly NodeId[];
  readonly owner: Owner | undefined;
  /** The place it is, where an argument by `&` gives it. */
  readonly place?: Place;
  /**
   * The function value it is, where this body knows what that runs (`FlowState.callees`), live or
   * not: one holding nothing tracked is no node, yet a call substituting it runs it
   * (calls/callbacks/substituted-invocations.ts).
   */
  readonly known?: NodeId;
}

/** What a call gives each input of its callee, by `inputKey`. */
export type Bindings = ReadonlyMap<string, Bound>;

const unbound: Bound = { nodes: [], owner: undefined };

/** Binds the arguments by parameter, naming value operands as `valueNode` says, canonically by default. */
export function functionBindings(
  at: At,
  call: Pick<FunctionCall, 'binding' | 'function'>,
  args: readonly Argument[],
  valueNode?: (value: NodeId) => NodeId,
): Bindings {
  const bindings = new Map<string, Bound>();
  call.binding.forEach((source, index) => {
    const input: Input = { kind: 'parameter', index };
    if (source.kind === 'argument') {
      bindings.set(inputKey(input), argumentBound(at, args[source.index], valueNode));
    } else if (source.kind === 'rest') {
      const items = argumentsOf(source.items).map((each) =>
        argumentBound(at, args[each], valueNode),
      );
      bindings.set(inputKey(input), {
        nodes: items.flatMap(({ nodes }) => nodes),
        owner: undefined,
      });
    }
  });
  return bindings;
}

/** The inputs a call of a closure this body made binds: its arguments, captures, cells and self. */
export function closureBindings(
  at: At,
  closure: MadeClosure,
  callee: NodeId,
  args: readonly Argument[] = [],
): Bindings {
  const bindings = capturedBindings(at, closure, callee);
  for (const [key, bound] of parameterBindings(at, args)) {
    bindings.set(key, bound);
  }
  bindings.set(inputKey({ kind: 'self' }), nodesBound(at.state, [callee]));
  return bindings;
}

/** The parameters a call of a function value binds: its arguments, by position. */
export function parameterBindings(at: At, args: readonly Argument[]): Map<string, Bound> {
  return new Map(
    args.map((argument, index) => [
      inputKey({ kind: 'parameter', index }),
      argumentBound(at, argument),
    ]),
  );
}

/**
 * What `input` is bound to: as `bindings` say; for a global, the caller's own; for a part of an
 * input, that part of what the input is bound to.
 */
export function boundIn(at: At, bindings: Bindings, input: Input): Bound {
  if (input.kind === 'path') {
    const { nodes, state } = { nodes: at.analysis.nodes, state: at.state };
    const parts = boundIn(at, bindings, input.of).nodes.flatMap((root) => {
      const node = nodes.path(root, input.part, input.type);
      return state.reach.isLive(node) || materialize(nodes, state, node) ? [node] : [];
    });
    return { nodes: parts, owner: undefined };
  }
  return bindings.get(inputKey(input)) ?? globalBound(at, input);
}

function argumentBound(
  at: At,
  argument: Argument | undefined,
  valueNode?: (value: NodeId) => NodeId,
): Bound {
  if (argument === undefined) {
    return unbound;
  }
  if (argument.kind === 'value') {
    const named =
      valueNode?.(argument.value) ??
      at.analysis.canonOf(at.state, argument.value) ??
      argument.value;
    const bound = nodesBound(at.state, [named]);
    return at.state.callees.has(named) ? { ...bound, known: named } : bound;
  }
  const target = placeTarget(at.analysis, at.state, argument.place);
  return { ...nodesBound(at.state, [target.value]), owner: target.owner, place: argument.place };
}

function nodesBound(state: FlowState, nodes: readonly NodeId[]): Bound {
  return { nodes: nodes.filter((node) => state.reach.isLive(node)), owner: undefined };
}

function globalBound(at: At, input: Input): Bound {
  const { nodes } = at.analysis;
  if (input.kind !== 'global' && input.kind !== 'watched') {
    return unbound;
  }
  const slot = nodes.namedInput(input);
  if (!at.state.reach.isLive(slot.node)) {
    at.state.reach.fresh(slot.node);
    at.state.reach.markEscaped(slot.node);
  }
  return { nodes: [slot.node], owner: undefined };
}

/** The nodes `args` give: values, and places by their values and owners. */
export function nodesGiven(at: At, args: readonly Argument[]): readonly NodeId[] {
  return args.flatMap((argument) => {
    const { nodes, owner } = argumentBound(at, argument);
    return [...nodes, ...ownedBy(owner)];
  });
}

/** The nodes that own a place: a handle's or cell's object, or the variable holding it. */
export function ownedBy(owner: Owner | undefined): readonly NodeId[] {
  if (owner === undefined) {
    return [];
  }
  return owner.kind === 'heap' ? [owner.holder.node] : [owner.variable];
}
