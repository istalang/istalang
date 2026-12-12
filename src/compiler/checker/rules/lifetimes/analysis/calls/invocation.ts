/**
 * A callback result is an input where the body actually calls the parameter. Replaying the call
 * in its caller is valid when the evaluation reaches it once on every path, before an observation
 * or mutation of shared state. This fact joins with the rest of the forward state, so local
 * computations and branches do not impose an order. A different order keeps the ordinary summary.
 */

import { valuesReadBy } from '../../../../surface/flow/flow-graph.ts';
import type { Operation } from '../../../../surface/flow/flow-ir.ts';
import type { At } from '../state/bindings.ts';
import { readKindOf } from '../state/paths.ts';

/** Whether an operation could observe or change something a supplied closure may itself access. */
function observesSharedState({ analysis }: At, operation: Operation): boolean {
  const { nodes } = analysis;
  const mutable = (value: number) =>
    analysis.references.has(value) ||
    nodes.isCell(value) ||
    nodes.flow.values[value]?.kind === 'global';
  if (valuesReadBy(operation).some(mutable) || ('into' in operation && mutable(operation.into))) {
    return true;
  }
  switch (operation.op) {
    case 'call': {
      // A native taking only inert values by value can access no caller handle (§5.5).
      const { call, arguments: args } = operation;
      if (call.kind !== 'function') {
        return true;
      }
      return call.function.isExtern
        ? nodes.reachesDisposable(operation.into) ||
            args.some((arg) => arg.kind === 'place' || nodes.reachesDisposable(arg.value))
        : analysis.context.calleeSummary(call)?.observesHeap !== false;
    }
    case 'read':
      return (
        operation.part.kind === 'required' ||
        readKindOf(operation.part, analysis.context.facts.grain) === 'through'
      );
    case 'release':
      return operation.values.some((value) => nodes.reachesDisposable(value));
    case 'callValue':
    case 'write':
    case 'suspend':
    case 'unknown':
      return true;
    case 'make':
    case 'compute':
    case 'copy':
      return false;
    default: {
      const unhandled: never = operation;
      return unhandled;
    }
  }
}

/** Supplies the result of a known parameter invocation, or records the dependencies of what precedes it. */
export function suppliesInvocation({ analysis, state }: At, operation: Operation): boolean {
  const { nodes } = analysis;
  const result = nodes.invocation;
  if (result !== undefined && operation.op === 'callValue' && operation.arguments.length === 0) {
    const called = state.callees.get(operation.callee);
    if (called?.kind === 'parameter' && called.index === result.parameter) {
      state.invocation = state.invocation === 'pending' ? 'done' : 'ordered';
      const { node } = nodes.namedInput(result);
      state.reach.fresh(node);
      state.reach.markEscaped(node);
      state.reach.copy(operation.into, node);
      return true;
    }
  }
  if (
    (analysis.recording || state.invocation === 'pending') &&
    observesSharedState({ analysis, state }, operation)
  ) {
    if (analysis.recording) {
      analysis.observesHeap = true;
    }
    if (state.invocation === 'pending') {
      state.invocation = 'ordered';
    }
  }
  return false;
}
