/**
 * The lifetime analysis of one flow function (design.md §5): run forward to its fixed point from
 * its inputs, unrelated and reachable from its callers, then once more to make its findings, and
 * summed up over its inputs for the functions calling it.
 *
 * - **Its inputs start unrelated,** so anything that relates two of them by the time it returns is
 *   an effect of the call, and what its result relates to is how the call's result relates to its
 *   arguments. A reference parameter is its caller's place itself, so what it comes to hold is read
 *   off the variable, not the value it was given.
 * - **An async call's future** may come to reach every input its frames hold at an `await`, which,
 *   since parameters live until the function ends, is every input (design.md §5.3).
 * - **A nested function** is analysed once, as a function of its own, its findings joining this
 *   one's: it is in this function's text.
 * - **A function holding nothing that may reach a disposable** relates nothing, so one pass finds
 *   what the fixed point would: its calls' cycles and unseen code. Most of a test suite's closures
 *   are such, and an edit inside one analyses its whole suite again.
 */

import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Lambda } from '../../../../syntax/expressions/closures/lambdas.ts';
import type { NodeOf } from '../../../../syntax/tree/node.ts';
import { keptParameters, referenceParameters } from '../../../surface/flow/flow-graph.ts';
import type { FlowBlock, FlowFunction, ValueId } from '../../../surface/flow/flow-ir.ts';
import type { Type } from '../../../types/type/index.ts';
import { type ForwardRule, reachedBlocks, runForward } from '../../flow/solve.ts';
import type { Violation } from '../findings/finding.ts';
import { inputKey, type ParameterInvocation } from '../input.ts';
import type { CallSummary } from '../summaries/producer.ts';
import type { Summary } from '../summaries/summary.ts';
import { BodyAnalysis } from './body.ts';
import { type Ends, type Return, summarize } from './callers/summarize.ts';
import type { AnalysisContext } from './context.ts';
import { type CopyOpening, noteDisposalOpening } from './copy-openings.ts';
import { runOperation } from './operations.ts';
import { entryState } from './state/entry-state.ts';
import { clonedState, type FlowState, joinedStates } from './state/flow-state.ts';
import { Nodes } from './state/nodes.ts';
import { lazilySeparated, requiringSeparations, type Separated } from './unseen/separation.ts';

export interface Analysis {
  readonly summary: CallSummary;
  readonly suppliedInvocation?: boolean;
  readonly violations: readonly Violation[];
  /** Its inputs' types, by `inputKey`. */
  readonly inputTypes: ReadonlyMap<string, Type>;
  /** The summaries of the closures it makes, at any depth, by their flows. */
  readonly closures: ReadonlyMap<FlowFunction, Summary>;
  /**
   * What its flow's operations open, and those of the closures it makes, at any depth, by flow, at
   * the `nodes` grain (copy-openings.ts).
   */
  readonly copyOpenings: ReadonlyMap<FlowFunction, readonly CopyOpening[]>;
}

interface AnalyzeOptions {
  readonly invocation?: ParameterInvocation | undefined;
  readonly isAsync: boolean;
  /** Whether it is a closure's, whose callers are code nobody sees. */
  readonly nested?: boolean;
  /** The parameters taken by `&`. */
  readonly references: ReadonlySet<ValueId>;
  /** The parameters written `esc`, which code it can't see may keep (unseen/index.ts). */
  readonly kept: ReadonlySet<ValueId>;
  /**
   * Whether it is in a recursive group, whose findings name its inputs whole (callers/inputs.ts):
   * each round lifts each member's findings into the others', and parts of parts would grow
   * unbounded.
   */
  readonly recursive?: boolean;
}

/** Analyses `flow`, reading what it calls through `context`. */
export function analyze(
  context: AnalysisContext,
  flow: FlowFunction,
  options: AnalyzeOptions,
): Analysis {
  const nodes = new Nodes(flow, context.facts, options.recursive !== true, options.invocation);
  const once = holdsNothingTracked(nodes) ? analyzedOnce(context, nodes, options) : undefined;
  return once ?? analyzedToFixpoint(context, nodes, options);
}

/** Whether the analysis tracks no value of `nodes`' function, nor any of its inputs. */
function holdsNothingTracked(nodes: Nodes): boolean {
  return (
    nodes.flow.values.every((_, value) => !nodes.isTracked(value)) &&
    nodes.inputs.every((slot) => !nodes.isTracked(slot.node))
  );
}

/**
 * A function's analysis as one pass recording what it finds, where nothing ever relates: its
 * calls still carry their callees' cycles and unseen code. Undefined where a callee's summary
 * relates something after all (a global it reaches), which only the fixed point decides.
 */
function analyzedOnce(
  context: AnalysisContext,
  nodes: Nodes,
  options: AnalyzeOptions,
): Analysis | undefined {
  const nested: NestedAnalyses = new Map();
  // Tracking nothing, it has no input to separate.
  const analysis = analysisOf(context, nodes, options, { nested, separates: false });
  analysis.record();
  const entry = entryState(analysis);
  const state = clonedState(entry);
  const ends = noEnds();
  const reached = reachedBlocks(nodes.flow);
  for (const block of nodes.flow.blocks.filter((_, index) => reached[index] === true)) {
    runRecording(analysis, { block, state, ends, isAsync: options.isAsync });
  }
  return state.reach.live().length > 0
    ? undefined
    : analysisFound(analysis, { nested, entry, ends, isAsync: options.isAsync });
}

/**
 * A function's analysis run to its fixed point, relying on separation where it may: a recursive
 * group's members rely on it whatever they find, since choosing per round could tell a group's
 * rounds apart forever (unseen/separation.ts). The `nodes` grain requires its callers nothing, so
 * it relies on no separation: code it can't see reaches everything escaped.
 */
function analyzedToFixpoint(
  context: AnalysisContext,
  nodes: Nodes,
  options: AnalyzeOptions,
): Analysis {
  const nested: NestedAnalyses = new Map();
  const run = (separates: boolean) => runToFixpoint(context, nodes, options, { nested, separates });
  if (!context.policy.separates) {
    return run(false).found;
  }
  const separated = run(options.nested !== true);
  return options.recursive === true
    ? requiringSeparations(separated)
    : lazilySeparated(separated, () => run(false).found, context.facts.keyOf);
}

/** A function's analysis run forward to its fixed point, then once more recording what it finds. */
function runToFixpoint(
  context: AnalysisContext,
  nodes: Nodes,
  options: AnalyzeOptions,
  how: BodyOptions,
): Separated<Analysis> {
  const analysis = analysisOf(context, nodes, options, how);
  const { nested } = how;
  const rule: ForwardRule<FlowState> = {
    join: (states) => joinedStates(nodes, states),
    settled: (earlier, later) =>
      later.invocation === earlier.invocation &&
      later.reach.size() === earlier.reach.size() &&
      later.canon.size === earlier.canon.size &&
      later.callees.size === earlier.callees.size &&
      later.gives.size === earlier.gives.size,
    operation: (operation, state) => {
      runOperation(analysis, state, operation);
      return state;
    },
    enter: clonedState,
  };
  const entry = entryState(analysis);
  const reaching = runForward(nodes.flow, rule, entry);
  analysis.record();
  const ends = noEnds();
  nodes.flow.blocks.forEach((block, index) => {
    const start = reaching[index];
    if (start !== undefined) {
      runRecording(analysis, { block, state: clonedState(start), ends, isAsync: options.isAsync });
    }
  });
  return {
    found: analysisFound(analysis, { nested, entry, ends, isAsync: options.isAsync }),
    separations: [...analysis.separations.values()],
  };
}

/** Where a function's callers see it, gathered as its last run passes them. */
interface Gathered extends Ends {
  readonly returns: Return[];
  readonly seen: FlowState[];
}

function noEnds(): Gathered {
  return { returns: [], seen: [] };
}

/**
 * Runs `block`'s operations on `state` on the run recording findings, gathering where the
 * function's callers see it: where it returns, and where an async one waits or stops.
 */
function runRecording(
  analysis: BodyAnalysis,
  {
    block,
    state,
    ends,
    isAsync,
  }: {
    readonly block: FlowBlock;
    readonly state: FlowState;
    readonly ends: Gathered;
    readonly isAsync: boolean;
  },
): void {
  for (const operation of block.operations) {
    runOperation(analysis, state, operation);
    analysis.copies.ran(operation);
    if (isAsync && operation.op === 'suspend') {
      ends.seen.push(clonedState(state));
    }
  }
  if (
    state.invocation === 'ordered' ||
    (state.invocation === 'pending' && (block.exit.kind === 'return' || block.exit.kind === 'stop'))
  ) {
    analysis.invocationOrdered = true;
  }
  if (block.exit.kind === 'return') {
    // What the flow holds on to its end lets go there, where a disposal may run.
    noteDisposalOpening({ analysis, state }, () => false);
    analysis.copies.exited(block);
    ends.returns.push({ state, value: block.exit.value });
  } else if (isAsync && block.exit.kind === 'stop') {
    ends.seen.push(state);
  }
}

/** The nested functions a function's analysis made, analysed once each. */
type NestedAnalyses = Map<FlowFunction, Analysis & { readonly isAsync: boolean }>;

/** Where an analysis keeps its nested functions' analyses, and whether it separates. */
interface BodyOptions {
  readonly nested: NestedAnalyses;
  readonly separates: boolean;
}

/** A function's analysis as it starts, keeping its nested functions' in `nested`. */
function analysisOf(
  context: AnalysisContext,
  nodes: Nodes,
  options: AnalyzeOptions,
  { nested, separates }: BodyOptions,
): BodyAnalysis {
  return new BodyAnalysis(nodes, context, options, {
    separates,
    analyze: (inner, site, signature) => {
      const known = nested.get(inner);
      if (known !== undefined) {
        return known;
      }
      const isAsync = isAsyncSite(site);
      const innerParameters = signature?.kind === 'function' ? signature.parameters : [];
      const found = {
        ...analyze(context, inner, {
          isAsync,
          references: referenceParameters(inner, innerParameters),
          kept: keptParameters(inner, innerParameters),
          nested: true,
        }),
        isAsync,
      };
      nested.set(inner, found);
      return found;
    },
  });
}

/** What `analysis` found, its nested functions' findings among its own, and its summary. */
function analysisFound(
  analysis: BodyAnalysis,
  found: {
    readonly nested: NestedAnalyses;
    readonly entry: FlowState;
    readonly ends: Ends;
    readonly isAsync: boolean;
  },
): Analysis {
  const nested = [...found.nested.values()];
  const nestedViolations = nested.flatMap(({ violations }) => violations);
  const summary = summarize(analysis, found.entry, found.ends, found.isAsync);
  return {
    summary,
    suppliedInvocation:
      analysis.nodes.invocation !== undefined &&
      !analysis.invocationOrdered &&
      found.ends.returns.some(({ state }) => state.invocation === 'done'),
    violations: [
      ...[...analysis.violations.values()].flatMap((at) => [...at.values()]),
      ...nestedViolations,
    ],
    inputTypes: new Map(
      analysis.nodes.inputs.flatMap(({ input, type }) =>
        type === undefined ? [] : [[inputKey(input), type] as const],
      ),
    ),
    closures: new Map(
      [...found.nested].flatMap(([flow, inner]) => [
        [flow, inner.summary] as const,
        ...inner.closures,
      ]),
    ),
    copyOpenings: new Map([
      [analysis.nodes.flow, analysis.copies.openings],
      ...nested.flatMap((inner) => [...inner.copyOpenings]),
    ]),
  };
}

function isAsyncSite(site: NodeOf<string>): boolean {
  if (site.kind === 'Lambda' || site.kind === 'FunctionDeclaration') {
    return (site as Lambda | FunctionDeclaration).qualifiers.async !== undefined;
  }
  return false;
}
