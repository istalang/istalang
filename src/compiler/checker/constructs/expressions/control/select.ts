/**
 * `select` (§15.4): races futures and runs the case of the first to resolve.
 *
 * - `await select` waits, so only an async function writes one, and it has no `else`. A `select`
 *   without `await` never waits, so any function may write one, and it needs `else`, which runs
 *   when no case's future has resolved.
 * - Each case's expression is an awaitable, checked in source order before its body, and waited on
 *   through its `onAwait` as an `await` is (await.ts). `as name` binds what it gives; a case without `as` discards it, so a value that must be used (§16), such
 *   as a `Result`, is reported as a bare expression's would be.
 * - The case bodies and `else` agree on the select's type as an `if`'s branches do
 *   (constructs/expressions/control/branches.ts).
 * - A case on the function's own call's `disposing()` runs while the call is being disposed, so
 *   an `await` in its body stops the call instead of waiting (§16), which is warned about. The
 *   runtime decides cleanup by the future; the warning sees it where the case calls `disposing`
 *   on the function's own name, not through a variable holding that future.
 */

import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import type { Select, SelectCase } from '../../../../syntax/expressions/control/select.ts';
import { selectCasesOf } from '../../../../syntax/expressions/control/select.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { checkDiscarded } from '../../../rules/disposal/must-use.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { ownCallerOf } from '../../closures/own-calls.ts';
import { awaitedThrough, reportWait } from './await.ts';
import { Branches } from './branches.ts';

export function checkSelect(context: BodyContext, node: Select, expected: Type | undefined): Type {
  reportForm(context, node);
  const branches = new Branches(context, node, expected);
  for (const selectCase of selectCasesOf(node)) {
    checkCaseFuture(context, selectCase, !node.awaits || context.inAsync);
    if (watchesOwnDisposal(context, selectCase.future)) {
      context.functions.current.cleanup(() => branches.add(selectCase.body));
    } else {
      branches.add(selectCase.body);
    }
  }
  if (node.elseClause !== undefined) {
    branches.add(node.elseClause.body);
  }
  return branches.agreedType();
}

/** Whether `future` is the `disposing()` of the current function's own call (§16). */
function watchesOwnDisposal(context: BodyContext, future: Expression): boolean {
  const bare = unparenthesized(future);
  if (bare.kind !== 'Call' || bare.callee.kind !== 'MemberAccess') {
    return false;
  }
  const call = context.calls.of(bare);
  const { module, name } = wellKnown.disposing;
  return (
    call?.kind === 'function' &&
    context.checker.languageFunctions(module, name).includes(call.function) &&
    ownCallerOf(context, bare.callee.target) === context.functions.current.function
  );
}

/** Reports a select that waits outside an async function, or has `else` exactly when it waits. */
function reportForm(context: BodyContext, node: Select): void {
  if (node.awaits) {
    reportWait(context, node.span);
  }
  if (node.awaits && node.elseClause !== undefined) {
    context.report(checkerDiagnostics.awaitedSelectElse(node.elseClause.span));
  }
  if (!(node.awaits || node.elseClause !== undefined)) {
    context.report(checkerDiagnostics.selectWithoutElse(node.span));
  }
}

/**
 * Checks a case's awaitable, its kind where `checksKind` says, a blocking select outside an async
 * function being refused already, and binds or discards the value it gives.
 */
function checkCaseFuture(context: BodyContext, selectCase: SelectCase, checksKind: boolean): void {
  const future = context.settled(selectCase.future);
  const value = awaitedThrough(context, {
    node: selectCase,
    operand: selectCase.future,
    type: future,
    failure: () => checkerDiagnostics.caseNeedsFuture(selectCase.future.span, typeText(future)),
    checksKind,
  })?.value;
  if (selectCase.binding !== undefined) {
    const type = value ?? errorType;
    context.variables.declare(selectCase.binding, type);
    context.variables.recordTargets(selectCase, [{ name: selectCase.binding, type, path: [] }]);
  } else if (value !== undefined) {
    checkDiscarded(context, selectCase.future, value);
  }
}
