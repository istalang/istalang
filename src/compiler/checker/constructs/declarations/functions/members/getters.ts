/**
 * Getters (§5.2): a method declared `fn get name`, read as a field is, `x.g`, which is the call `g(x)`.
 * This is the declaration's rule; reading one is constructs/expressions/access/getter-reads.ts.
 *
 * - A getter's shape is what a read can call (`readsAsGetter`): nothing beyond `self`, by value,
 *   not async. Member lookup reads the same rule, so a getter declared otherwise is no member of
 *   anything, and this report is its one.
 * - Only a module's own function is one, which the parser holds: a trait requires a field instead,
 *   which a getter meets (§8.2), an extern's code is the host's, and a local function is no method.
 */

import type { ModuleId } from '../../../../../program/module-ids.ts';
import { readsAsGetter } from '../../../../../syntax/declarations/function-roles.ts';
import type { FunctionDeclaration } from '../../../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';

/** What a getter's declaration asks of `node` of `module`. */
export function checkGetter(
  checker: CheckerContext,
  module: ModuleId,
  node: FunctionDeclaration,
): void {
  if (!readsAsGetter(node)) {
    checker.report(module, checkerDiagnostics.getterShape(node.name.span, node.name.text));
  }
}
