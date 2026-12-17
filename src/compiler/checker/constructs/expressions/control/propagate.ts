/**
 * Postfix `?` chooses its exit from the operand's static type (§12). An optional whose union
 * explicitly offers a Result has two possible exits; a boxed value uses ordinary presence.
 * The return scope checks the exit against the enclosing function's declared or inferred result.
 * On a value never none nor a Result, `?` has no exit: it gives the value, warned of as `??` is.
 */

import type { Propagate } from '../../../../syntax/expressions/control/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { PropagationExit } from '../../../surface/body/propagation.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { optionalOperand } from '../access/optionals.ts';
import { stoppedOperation } from '../stopped-operations.ts';
import { carrierOf } from './carriers.ts';

export function checkPropagate(context: BodyContext, node: Propagate): Type {
  const type = context.settled(node.operand);
  const operand = { node: node.operand, type };
  const stopped = stoppedOperation(context, node, [operand]);
  if (stopped !== undefined) {
    return stopped;
  }
  const carrier = carrierOf(context.checker, type);
  if (carrier.kind === 'result') {
    return propagated(context, node, carrier.ok, { kind: 'err', error: carrier.err });
  }
  if (carrier.kind === 'ambiguous') {
    context.report(checkerDiagnostics.ambiguousPropagation(node.operand.span, '?', typeText(type)));
    return errorType;
  }
  const value = optionalOperand(context, operand, '?');
  if (value === undefined) {
    context.decisions.recordPropagation(node, { kind: 'present' });
    return type;
  }
  return propagated(context, node, value, { kind: 'none' });
}

/** Records both uses of the exit selected here: the function's return check and the node's flow. */
function propagated(
  context: BodyContext,
  node: Propagate,
  value: Type,
  exit: PropagationExit,
): Type {
  context.decisions.recordPropagation(node, exit);
  context.returns.propagate(context, exit, node.span);
  return value;
}
