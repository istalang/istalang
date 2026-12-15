/**
 * `select` (§15.4): races futures and runs the case of the first to resolve.
 *
 * - `await select` waits, so only an async function writes one, and it has no `else`. A `select`
 *   without `await` never waits, so any function may write one, and it needs `else`, which runs
 *   when no case's future has resolved.
 * - Each case's expression is an awaitable, checked in source order before any body, since
 *   selection happens only once every case is evaluated (§15.4), and waited on through its
 *   `onAwait` as an `await` is (await.ts). Each body then runs from the facts after every case's
 *   expression, never from a sibling body's. `as name` binds what it gives; a case without `as` discards it, so a value that must be used (§16), such
 *   as a `Result`, is reported as a bare expression's would be.
 * - The case bodies and `else` agree on the select's type as an `if`'s branches do
 *   (constructs/expressions/control/branches.ts).
 */

import type { Select, SelectCase } from '../../../../syntax/expressions/control/select.ts';
import { selectCasesOf } from '../../../../syntax/expressions/control/select.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { checkDiscarded } from '../../../rules/disposal/must-use.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { awaitedThrough, reportWait } from './await.ts';
import { Branches } from './branches.ts';

export function checkSelect(context: BodyContext, node: Select, expected: Type | undefined): Type {
  reportForm(context, node);
  const branches = new Branches(context, node, expected);
  const cases = selectCasesOf(node);
  for (const selectCase of cases) {
    checkCaseFuture(context, selectCase, !node.awaits || context.inAsync);
  }
  const evaluated = context.narrowing.current;
  for (const selectCase of cases) {
    branches.add(selectCase.body, evaluated);
  }
  if (node.elseClause !== undefined) {
    branches.add(node.elseClause.body, evaluated);
  }
  branches.join();
  return branches.agreedType();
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
