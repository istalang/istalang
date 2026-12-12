/**
 * The fix for a `let` never reassigned (§7.1): declare it with `const`. A declaration some of whose
 * names do change can't become one `const` without splitting it, which is the writer's choice, so
 * it offers no fix. A `transient let` is never warned about, so the keyword is the declaration's
 * first word.
 */

import { checkerDiagnostics } from '../../../compiler/checker/diagnostics/index.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { nodesAt } from '../../../compiler/syntax/tree/traversal.ts';
import type { Fix } from './quick-fix.ts';

const keyword = 'let';

export const declareConst: Fix = (diagnostic, { tree }) => {
  const [, othersChange] = checkerDiagnostics.letNeverReassigned.argumentsOf(diagnostic) ?? [];
  const declaration = nodesAt(tree, diagnostic.span.start).findLast(
    (node) => node.kind === 'VariableDeclaration',
  );
  if (othersChange !== false || declaration === undefined) {
    return [];
  }
  const { start } = spanIn(tree, declaration.span);
  const span = { start, end: start + keyword.length };
  return tree.source.text.slice(span.start, span.end) === keyword
    ? [{ kind: 'edits', title: "Declare it with 'const'", edits: [{ span, text: 'const' }] }]
    : [];
};
