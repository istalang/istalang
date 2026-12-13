/**
 * What a call's spelling says once inference commits its targets, so trial overloads cannot speak.
 *
 * - A selected function can itself be named inside an annotation. Resolve its warning message only
 *   after checking the module, so checking a use never recursively demands its own annotations.
 * - A call spelled through an alias is hinted at the name (§5.5), once however many passes made
 *   it; the editor's quick fix respells it (alias-rewrites).
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { calleeNameOf } from '../../../syntax/expressions/calls/readings.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { CheckedModule } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { isCalling } from '../../surface/calls/call-sites.ts';
import type { MadeCall } from '../../surface/calls/call-walks.ts';
import { aliasTargetOf } from '../../surface/calls/resolved-call.ts';

export function noteFunctionUses(
  { checker, module }: CheckedModule,
  calls: readonly MadeCall[],
  localUses: Iterable<readonly [NodeOf<string>, FunctionDeclaration]>,
): void {
  function note(site: NodeOf<string>, declaration: FunctionDeclaration): void {
    if (declaration.annotations !== undefined) {
      checker.entries.note({ kind: 'annotatedUse', module, span: site.span, declaration });
    }
  }
  for (const { site, call } of calls) {
    note(site, call.function);
  }
  for (const [site, declaration] of localUses) {
    note(site, declaration);
  }
}

/**
 * Hints each call site spelled through an alias, naming the first pass's target. Only a loop over
 * fields checks a site in several passes, which may resolve it differently; such a call is never
 * respelled (alias-rewrites).
 */
export function hintAliasSpellings(context: CheckedModule, calls: readonly MadeCall[]): void {
  const hinted = new Set<NodeOf<string>>();
  for (const { kind, site, call } of calls) {
    const name = kind === 'call' && isCalling(site) ? calleeNameOf(site) : undefined;
    const target = name === undefined ? undefined : aliasTargetOf(call, name);
    if (name !== undefined && target !== undefined && !hinted.has(site)) {
      hinted.add(site);
      context.report(checkerDiagnostics.aliasSpelled(name.span, name.text, target.name.text));
    }
  }
}
