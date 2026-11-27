/**
 * A selected function can itself be named inside an annotation. Resolve its warning message only
 * after checking the module, so checking a use never recursively demands its own annotations.
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { MadeCall } from '../../contexts/calls/call-walks.ts';
import type { CheckedModule } from '../../contexts/context.ts';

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
