/**
 * A call that would pass its caller's key and can't (§6.1): its callee takes `__caller` in its
 * context, which the call fills, from a lambda its siblings leave no key (caller-keys.ts), so the
 * callee reads `none`, as through a function value, where its author would expect a key. Warned of
 * at the call, once the bodies holding it are checked: a function's code and defaults, a constant's
 * initializer, a struct's field defaults.
 *
 * Rejected: warning as a body is diagnosed (wiring/body/body-checker/diagnose.ts). A lambda's key
 * reads its siblings' types from the body holding them, the very body being finished there.
 */

import { callerParameter } from '../../../../foundation/language/well-known/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import { contextFieldsOf } from '../../types/fitting/fit/conversions/contexts.ts';

/** Warns of each call `bodies`, all of `module`, make that leaves out a key it can't pass. */
export function checkKeylessCalls(
  checker: CheckerContext,
  module: ModuleId,
  bodies: readonly (CheckedBody | undefined)[],
): void {
  for (const made of bodies.flatMap((body) => body?.madeCalls() ?? [])) {
    const { call, site } = made;
    if (
      made.kind === 'call' &&
      call.kind === 'function' &&
      takesCaller(checker, call.function) &&
      checker.callers.keyAt(module, site) === undefined
    ) {
      checker.report(module, checkerDiagnostics.keylessCaller(site.span, call.function.name.text));
    }
  }
}

/** Whether `declaration`'s context holds `__caller`, which its direct calls fill with a key. */
function takesCaller(
  checker: Pick<CheckerContext, 'contextParameterOf'>,
  declaration: FunctionDeclaration,
): boolean {
  const fields = contextFieldsOf(checker.contextParameterOf(declaration)?.type);
  return fields?.some(({ name }) => name === callerParameter) ?? false;
}
