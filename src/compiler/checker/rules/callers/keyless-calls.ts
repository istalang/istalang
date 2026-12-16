/**
 * A call that would pass its caller's key and can't (§6.1): its callee takes `__caller`, which the
 * call leaves out, from a lambda its siblings leave no key (caller-keys.ts), so the callee reads
 * `none`, as through a function value, where its author would expect a key. Warned of at the
 * call, once its function's code and defaults are checked; a call naming `__caller` gives its own.
 */

import type { ModuleId } from '../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { isCallerParameter } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { FunctionCall } from '../../surface/calls/resolved-call.ts';

/** Warns of each call `declaration`'s code and defaults make that leaves out a key it can't pass. */
export function checkKeylessCalls(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): void {
  const bodies = [checker.bodyOf(declaration), checker.defaultsOf(declaration)];
  for (const made of bodies.flatMap((body) => body?.madeCalls() ?? [])) {
    const { call, site } = made;
    if (
      made.kind === 'call' &&
      call.kind === 'function' &&
      leavesCallerOut(checker, call) &&
      checker.callers.keyAt(module, site) === undefined
    ) {
      checker.report(module, checkerDiagnostics.keylessCaller(site.span, call.function.name.text));
    }
  }
}

/** Whether `call`'s function takes `__caller`, and the call leaves it to its default. */
function leavesCallerOut(checker: CheckerContext, call: FunctionCall): boolean {
  if (call.function.caller === undefined) {
    return false;
  }
  const parameters = checker.parametersOf(call.function);
  return (
    call.binding[parameters.findIndex(({ node }) => isCallerParameter(node))]?.kind === 'default'
  );
}
