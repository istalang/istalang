/**
 * The lifetime analysis of one flow function (design.md §5): run forward to its fixed point from
 * its inputs, unrelated and reachable from its callers, its findings made on the states it settles on
 * (../../flow/solve.ts `runRecorded`), and summed up over its inputs for the functions calling it.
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
import type { FlowBlock, FlowFunction, Operation, ValueId } from '../../../surface/flow/flow-ir.ts';
import type { Type } from '../../../types/type/index.ts';
import { type ForwardRule, reachedBlocks, runRecorded } from '../../flow/solve.ts';
import type { Violation } from '../findings/finding.ts';
import { inputKey } from '../input.ts';
import type { Summary } from '../summaries/summary.ts';
import { BodyAnalysis } from './body.ts';
import { type Ends, type Return, summarize } from './callers/summarize.ts';
import type { AnalysisContext } from './context.ts';
import type { CopyOpening, KnownValueCall } from './copy-openings/copy-record.ts';
import { noteCopyOpenings, noteOutlivingOpenings } from './copy-openings/index.ts';
import { noteDisposalOpening } from './copy-openings/state-openings.ts';
import { runOperation } from './operations.ts';
import { entryState } from './state/entry-state.ts';
import { clonedState, type FlowState, isSettled } from './state/flow-state/facts.ts';
import { joinedStates } from './state/flow-state/index.ts';
import { Nodes } from './state/nodes.ts';
import { lazilySeparated, requiringSeparations, type Separated } from './unseen/separation.ts';

export interface Analysis {
  readonly summary: Summary;
  readonly violations: readonly Violation[];
  /** Its inputs' types, by `inputKey`. */
  readonly inputTypes: ReadonlyMap<string, Type>;
  /** The summaries of the closures it makes, at any depth, by their flows. */
  readonly closures: ReadonlyMap<FlowFunction, Summary>;
  /**
   * What its flow's operations open, and those of the closures it makes, at any depth, by flow, at
   * the `nodes` grain (copy-openings/index.ts).
   */
  readonly copyOpenings: ReadonlyMap<FlowFunction, readonly CopyOpening[]>;
  /**
   * What each call of a function value in its flow, and in those of the closures it makes, runs,
   * where the body making the call knows it (copy-openings/copy-record.ts `KnownValueCall`).
   */
  readonly valueCalls: ReadonlyMap<Operation, KnownValueCall>;
}

interface AnalyzeOptions {
  /**
   * The function whose own code it is, whose call is active while it runs; none for a nested
   * function or a constant's, which may run inside any call.
   */
  readonly running?: FunctionDeclaration;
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
  /**
   * Whether the value it returns fills a holder of its own that opens it: a default's, filling a
   * parameter its function's body opens (§6.1).
   */
  readonly resultOpened?: boolean;
}

/** Analyses `flow`, reading what it calls through `context`. */
export function analyze(
  context: AnalysisContext,
  flow: FlowFunction,
  options: AnalyzeOptions,
): Analysis {
  const nodes = new Nodes(flow, context.facts, options.recursive !== true);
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
  if (!context.policy.findsCycles) {
    return run(false).found;
  }
  const separated = run(options.nested !== true);
  return options.recursive === true
    ? requiringSeparations(separated)
    : lazilySeparated(separated, () => run(false).found, context.facts.keyOf);
}

/** A function's analysis run forward to its fixed point, whose states it records what it finds on. */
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
    settled: isSettled,
    operation: (operation, state) => {
      runOperation(analysis, state, operation);
      return state;
    },
    enter: clonedState,
  };
  const entry = entryState(analysis);
  const ends = noEnds();
  runRecorded(nodes.flow, rule, {
    entry,
    begin: () => analysis.record(),
    record: (block, reached) => {
      const state = clonedState(reached);
      runRecording(analysis, { block, state, ends, isAsync: options.isAsync });
      return state;
    },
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
  if (block.exit.kind === 'return') {
    // What the flow holds on to its end lets go there, where a disposal may run.
    const { flow } = analysis.nodes;
    const values = state.reach
      .live()
      .filter((node) => node >= 0 && node < flow.values.length && !flow.captures.includes(node));
    noteDisposalOpening({ analysis, state }, { handedOn: () => false, letting: values });
    if (analysis.resultOpened && block.exit.value !== undefined) {
      noteCopyOpenings({ analysis, state }, [block.exit.value], false);
    }
    noteOutlivingOpenings({ analysis, state }, block.exit.value);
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
    valueCalls: new Map([
      ...analysis.copies.valueCalls,
      ...nested.flatMap((inner) => [...inner.valueCalls]),
    ]),
  };
}

function isAsyncSite(site: NodeOf<string>): boolean {
  if (site.kind === 'Lambda' || site.kind === 'FunctionDeclaration') {
    return (site as Lambda | FunctionDeclaration).qualifiers.async !== undefined;
  }
  return false;
}
