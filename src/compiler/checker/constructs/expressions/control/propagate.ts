/**
 * Postfix `?` chooses its exit from the operand's static type (§12). An optional whose union
 * explicitly offers a Result has two possible exits; a boxed value uses ordinary presence.
 * The return scope checks the exit against the enclosing function's declared or inferred result.
 * On a value never none nor a Result, `?` has no exit: it gives the value, warned of as `??` is.
 */

import type { Propagate } from '../../../../syntax/expressions/control/index.ts';
import type { BodyContext } from '../../../contexts/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { stoppedOperation } from '../../../resolution/calls/stopped-operations.ts';
import type { PropagationExit } from '../../../surface/propagation.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { membersOf, type Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { resultPartsOf } from '../../../types/type/well-known.ts';
import { optionalOperand } from '../access/optionals.ts';

export function checkPropagate(context: BodyContext, node: Propagate): Type {
  const type = context.settled(node.operand);
  const operand = { node: node.operand, type };
  const stopped = stoppedOperation(context, node, [operand]);
  if (stopped !== undefined) {
    return stopped;
  }
  const { checker } = context;
  const result = resultPartsOf(checker, type);
  if (result !== undefined) {
    return propagated(context, node, result.ok, { kind: 'err', error: result.err });
  }
  const value = optionalOperand(context, operand, '?');
  if (value === undefined) {
    context.decisions.recordPropagation(node, { kind: 'present' });
    return type;
  }
  if (membersOf(value).some((member) => resultPartsOf(checker, member) !== undefined)) {
    context.report(checkerDiagnostics.ambiguousPropagation(node.operand.span, typeText(type)));
    return errorType;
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
