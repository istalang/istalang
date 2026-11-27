/**
 * A direct call can run a producer in the caller's state when its summary permits it. Arguments were
 * evaluated before the producer ran: the operand temporaries still hold those values even if the
 * producer changed a variable or a path they were read from.
 */

import type { FunctionCall } from '../../../../surface/calls/resolved-call.ts';
import type { Argument, Operation } from '../../../../surface/flow/flow-ir.ts';
import { inputKey } from '../../input.ts';
import type { CallSummary } from '../../summaries/producer.ts';
import { type At, closureBindings, functionBindings } from '../state/bindings.ts';
import { applySummary } from './calls.ts';
import { withDefaults } from './given.ts';

type DirectCall = Extract<Operation, { op: 'call' }>;

/** A known nullary closure. Only copies preserving the callable retain this identity. */
function producerAt({ state }: At, argument: Argument | undefined) {
  if (argument?.kind !== 'value') {
    return;
  }
  const node = argument.value;
  const closure = state.callees.get(node);
  if (closure?.kind !== 'closure' || closure.flow.parameters.length > 0) {
    return;
  }
  return { node, closure };
}

export function directCall(
  at: At,
  operation: DirectCall,
  call: FunctionCall,
  summary: CallSummary,
): void {
  const { site, into, arguments: args } = operation;
  const made = {
    site,
    into,
    callee: call.function,
    call,
    isAsync: call.function.qualifiers.async !== undefined,
  };
  const { producer } = summary;
  if (producer !== undefined) {
    const source = call.binding[producer.result.parameter];
    const type = at.analysis.context.substitute(producer.result.type, call);
    const known = producerAt(at, source?.kind === 'argument' ? args[source.index] : undefined);
    if (known !== undefined) {
      const key = inputKey(producer.result);
      const value = at.analysis.nodes.invokedAt(operation, type);
      const bindings = new Map(functionBindings(at, call, args, (operand) => operand));
      applySummary(
        at,
        { site, into: value, callee: undefined, call: undefined, isAsync: known.closure.isAsync },
        known.closure.summary,
        closureBindings(at, known.closure, known.node),
      );
      bindings.set(key, { nodes: at.state.reach.isLive(value) ? [value] : [], owner: undefined });
      applySummary(at, made, producer.summary, bindings);
      at.analysis.release(at.state, value);
      return;
    }
  }
  applySummary(at, made, summary, withDefaults(at, operation, functionBindings(at, call, args)));
}
