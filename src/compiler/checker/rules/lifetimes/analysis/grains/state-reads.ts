/**
 * Whether the value an operation gives was read out of state (grains/nodes.ts `nodeOrigins`;
 * proposal 25B, rule 2): behind a handle, out of a value that was, or given by a call whose result
 * its callee read there, the callee a function named, a function value the body knows (a closure
 * it made, one that closure captured), or a witness the call's instantiation names.
 */

import type { Operation } from '../../../../surface/flow/flow-ir.ts';
import { isHandleType } from '../../../../types/properties/handles.ts';
import type { Type } from '../../../../types/type/index.ts';
import { isBehind, type WitnessInput } from '../../input.ts';
import type { Summary } from '../../summaries/summary.ts';
import { isOwnInput, type ResultSource, type ValueSource } from '../../summaries/value-sources.ts';
import type { HandleReach } from '../../type-facts/reach.ts';
import { mayHoldNode } from '../copy-openings/holders.ts';
import type { At } from '../state/bindings.ts';
import type { NodeId } from '../state/node-numbering.ts';

/** What calling the function value `callee` does, where the body knows the function it runs. */
export function knownSummaryOf({ analysis, state }: At, callee: NodeId): Summary | undefined {
  const known = state.callees.get(callee);
  if (known?.kind === 'closure') {
    return known.summary;
  }
  return known?.kind === 'function' ? analysis.context.calleeSummary(known.call) : undefined;
}

/** Whether what the function value `callee` gives was read out of state, as far as the body knows. */
function givesState(at: At, callee: NodeId): boolean {
  const relations = knownSummaryOf(at, callee)?.result.relations ?? [];
  return relations.some(({ input, ofState }) => ofState === true || isBehind(input));
}

/**
 * Whether what the function the closure `operation` calls captured at `index` gives was read out
 * of state: the closure a body made, whose captures it knows.
 */
function capturedGivesState(at: At, operation: Operation, index: number | undefined): boolean {
  const known = operation.op === 'callValue' ? at.state.callees.get(operation.callee) : undefined;
  const captured =
    known?.kind === 'closure' && index !== undefined ? known.parts[index] : undefined;
  return captured !== undefined && givesState(at, captured);
}

/**
 * Whether what the witness standing for `witness` at the call `operation` gives was read out of
 * state: a function the call's instantiation names, by its summary; one only a caller names tells
 * nothing here, and that caller reads it at its own call.
 */
function witnessGivesState({ analysis }: At, operation: Operation, witness: WitnessInput): boolean {
  if (operation.op !== 'call' || operation.call.kind !== 'function') {
    return false;
  }
  const met = analysis.context.witnessFor(witness, operation.call);
  const relations =
    met?.kind === 'function' ? (analysis.context.calleeSummary(met)?.result.relations ?? []) : [];
  return relations.some(({ input, ofState }) => ofState === true || isBehind(input));
}

/** Whether `into`, given by an operation of `sources`, holds a read of state (the banner). */
export function readsState(
  at: At,
  sources: readonly ValueSource[],
  { operation, into }: { readonly operation: Operation; readonly into: NodeId },
): boolean {
  const { analysis, state } = at;
  const reads = (value: NodeId) => state.stateShares.has(value);
  const isFunction = analysis.nodes.typeOf(into)?.kind === 'function';
  return sources.some((source) => {
    switch (source.kind) {
      case 'copy':
        return reads(source.from);
      case 'part':
        return !isFunction && (source.part.kind === 'behind' || reads(source.from));
      case 'made':
        return !isFunction && reads(source.from);
      case 'result':
        return (
          (source.invoked !== undefined && givesState(at, source.invoked)) ||
          capturedGivesState(at, operation, source.invokedCapture) ||
          (source.witness !== undefined && witnessGivesState(at, operation, source.witness)) ||
          resultReadsState(analysis.nodes, source, reads)
        );
      default:
        return false;
    }
  });
}

/**
 * Whether a call's result holds state by `source`: behind an input's handle, read out of state its
 * callee found behind one the input holds (`ResultRelation.ofState`), or an argument that does.
 */
function resultReadsState(
  nodes: { readonly typeOf: (node: NodeId) => Type | undefined },
  source: ResultSource,
  reads: (value: NodeId) => boolean,
): boolean {
  // A result only sharing with an input, a `clone`'s, is a holder of its own of what it shares.
  if (source.items || source.relation === 'movedFrom' || source.relation === 'shares') {
    return false;
  }
  if (source.behind || source.ofState) {
    return true;
  }
  const { argument, relation } = source;
  if (!isOwnInput(source) || argument === undefined) {
    return false;
  }
  // A handle reaching the result holds it in its state; a result holding the handle holds no
  // state by that, a handle being no node a write opens. A value holds it as a part.
  const type = nodes.typeOf(argument);
  return type !== undefined && isHandleType(type) ? relation === 'reachedBy' : reads(argument);
}

/**
 * Whether `value` may share a node with state at all: all but a value whose type is known and
 * holds no node. Wider than `holdsNodeByValue`, which asks who holds a node by value: a handle read
 * out of state names it, a function value read holds what it captured, and a future's frame holds
 * what its call was given (`mayHoldNode`), each a read of state its readers follow. Decided where
 * the value is given, not where a holder is read, so what is made of an `Int` read behind a handle
 * inherits no share from it.
 */
export function mayShareWithState({ analysis }: At, value: NodeId): boolean {
  const type = analysis.nodes.typeOf(value);
  return (
    (type !== undefined && isHandleType(type)) || mayHoldNode(analysis, { kind: 'value', value })
  );
}

/**
 * Whether what code nobody sees gives, given `given`, may be a read of state: something it is
 * given may reach a handle, whose state no summary says the code left alone, so its result may
 * hold a node that state holds too. Asked of a requirement's call only an instantiation names the
 * witness of, which no caller's call names either where every caller is generic.
 *
 * Over-asked on purpose, a `clone` answering it. Rejected: asking it of every call of code nobody
 * sees. An unknown function value's result would join too, at each plain `f()`, though the caller
 * knowing that function substitutes it; and of a trait bound on an `any` or a union's members,
 * which asked for some eighty clones in the examples where this asks for fourteen.
 */
export function unseenReadsState({ analysis, state }: At, given: readonly NodeId[]): boolean {
  return given.some(
    (node) => state.reach.isLive(node) && mayReachHandle(analysis.nodes.reachOf(node)),
  );
}

/** Whether a value of `reach` may hold or reach a handle, or a closure, which may reach any. */
function mayReachHandle(reach: HandleReach): boolean {
  // An unbounded node's kind is a string, a handle's its declaration (../../type-facts/reach.ts).
  const handles = (kinds: HandleReach['top']) =>
    kinds === 'any' || [...kinds].some((kind) => typeof kind !== 'string');
  return reach.topClosures || reach.innerClosures || handles(reach.top) || handles(reach.inner);
}
