/**
 * What a call gives its callee's inputs (calls/calls.ts applies a summary over them): the nodes
 * each argument is, by the callee's parameters.
 *
 * - **Arguments bind by parameter** (`Binding`): a rest parameter takes each item; a default is a
 *   value of the call's own (calls/given.ts, `withDefaults`).
 * - **An argument by `&`** is its place: its value stands for the parameter, and a write through it
 *   lands in what owns the place (places.ts).
 * - **A temporary naming a variable or a path** binds as that, so what the callee is given stays
 *   named past the statement making the call; handed over to a parameter its callee owns, it is the
 *   callee's own holder too (`handed`), apart from what it names.
 * - **A global the callee names** binds to the caller's own node for it, given as it was, so the
 *   caller's summary names it in turn; so does what a watching handle may give, and any global,
 *   each global the caller names too. What a callee's input may give back (`givenBack`) binds to
 *   what the value given for it gives back (../unseen/given-back.ts), in the caller's own inputs.
 */

import { argumentsOf } from '../../../../surface/calls/call-bindings.ts';
import type { ResolvedCall } from '../../../../surface/calls/resolved-call.ts';
import type { Argument, OperationOf, Place } from '../../../../surface/flow/flow-ir.ts';
import { handsOverParameter, handsOverToValue } from '../../../../surface/flow/hand-overs.ts';
import { type Input, inputKey } from '../../input.ts';
import type { BodyAnalysis } from '../body.ts';
import { capturedBindings } from '../captures.ts';
import { type GivenBackInput, givenBackOf } from '../unseen/given-back.ts';
import type { FlowState, MadeClosure } from './flow-state/facts.ts';
import { materialize } from './flow-state/index.ts';
import type { NodeId } from './node-numbering.ts';
import type { Nodes } from './nodes.ts';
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
  /**
   * The argument as given, where the call hands it over to a parameter its callee owns
   * (../../../../surface/flow/hand-overs.ts): the callee's own holder of what it names, which a
   * caller still reading that variable holds a second time (§6.1, §7.2).
   */
  readonly handed?: NodeId;
  /** What the value it is may give back, a function's or an `any`'s (../unseen/given-back.ts). */
  readonly givenBack?: () => readonly GivenBackInput[];
}

/** What a call gives each input of its callee, by `inputKey`. */
export type Bindings = ReadonlyMap<string, Bound>;

const unbound: Bound = { nodes: [], owner: undefined };

/** Binds the arguments by parameter, value operands canonically. */
export function functionBindings(
  at: At,
  call: Pick<ResolvedCall, 'kind' | 'binding' | 'function'>,
  args: readonly Argument[],
): Bindings {
  const bindings = new Map<string, Bound>();
  const { parametersOf } = at.analysis.context;
  call.binding.forEach((source, index) => {
    const input: Input = { kind: 'parameter', index };
    if (source.kind === 'argument') {
      const handed = handsOverParameter(call, index, parametersOf);
      bindings.set(inputKey(input), argumentBound(at, args[source.index], handed));
    } else if (source.kind === 'rest') {
      const items = argumentsOf(source.items).map((each) => argumentBound(at, args[each], false));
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
  call?: OperationOf<'callValue'>,
): Bindings {
  const bindings = capturedBindings(at, closure, callee);
  for (const [key, bound] of call === undefined ? [] : parameterBindings(at, call)) {
    bindings.set(key, bound);
  }
  bindings.set(inputKey({ kind: 'self' }), nodesBound(at.state, [callee]));
  return bindings;
}

/** The parameters `call` of a function value binds: its arguments, by position. */
export function parameterBindings(at: At, call: OperationOf<'callValue'>): Map<string, Bound> {
  const { flow } = at.analysis.nodes;
  return new Map(
    call.arguments.map((argument, index) => [
      inputKey({ kind: 'parameter', index }),
      argumentBound(at, argument, handsOverToValue(flow, call, index)),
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
  return bindings.get(inputKey(input)) ?? namedBound(at, bindings, input);
}

function argumentBound(at: At, argument: Argument | undefined, handed: boolean): Bound {
  if (argument === undefined) {
    return unbound;
  }
  if (argument.kind === 'value') {
    const { value } = argument;
    const named = at.analysis.canonOf(at.state, value) ?? value;
    const bound = {
      ...nodesBound(at.state, [named]),
      givenBack: () => givenBackOf(at.analysis, value),
      ...(handed && at.state.reach.isLive(value) ? { handed: value } : {}),
    };
    return at.state.callees.has(named) ? { ...bound, known: named } : bound;
  }
  const target = placeTarget(at.analysis, at.state, argument.place);
  return { ...nodesBound(at.state, [target.value]), owner: target.owner, place: argument.place };
}

function nodesBound(state: FlowState, nodes: readonly NodeId[]): Bound {
  return { nodes: nodes.filter((node) => state.reach.isLive(node)), owner: undefined };
}

/**
 * What an input the caller names itself is bound to: a global, a watched value or any global, its
 * own; what a callee's input gives back, what the value given for it gives back.
 */
function namedBound(at: At, bindings: Bindings, input: Input): Bound {
  switch (input.kind) {
    case 'global':
    case 'watched':
    case 'anyGlobal':
      return { nodes: namedInputNodes(at, [input]), owner: undefined };
    case 'givenBack': {
      const given = boundIn(at, bindings, input.of).givenBack?.() ?? [];
      return { nodes: namedInputNodes(at, given), owner: undefined };
    }
    default:
      return unbound;
  }
}

/** An input named while running, as `Nodes.namedInput` takes it. */
type NamedInput = Parameters<Nodes['namedInput']>[0];

/**
 * The nodes standing for this body's inputs `inputs`, each named as it is first met: any global's,
 * each live global it names besides.
 */
export function namedInputNodes(at: At, inputs: readonly NamedInput[]): readonly NodeId[] {
  const globals = at.analysis.nodes.globalNodes.filter((node) => at.state.reach.isLive(node));
  const nodes = inputs.flatMap((input) =>
    input.kind === 'anyGlobal' ? [namedNode(at, input), ...globals] : [namedNode(at, input)],
  );
  return [...new Set(nodes)];
}

/** The node standing for `input`, escaped from where the body first names it. */
function namedNode(at: At, input: NamedInput): NodeId {
  const slot = at.analysis.nodes.namedInput(input);
  if (!at.state.reach.isLive(slot.node)) {
    at.state.reach.fresh(slot.node);
    at.state.reach.markEscaped(slot.node);
  }
  return slot.node;
}

/** The nodes `args` give: values, and places by their values and owners. */
export function nodesGiven(at: At, args: readonly Argument[]): readonly NodeId[] {
  return args.flatMap((argument) => {
    const { nodes, owner } = argumentBound(at, argument, false);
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
