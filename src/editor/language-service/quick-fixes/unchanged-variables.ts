/**
 * The fix for a `let` never reassigned (§7.1): declare it with `const`. A declaration some of whose
 * names do change can't become one `const` without splitting it, which is the writer's choice, so
 * it offers no fix. The keyword is read from the tokens, since annotations may stand before it.
 */

import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { nodesAt } from '../../../compiler/syntax/tree/traversal.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { codeTokensOf } from '../reading/tokens.ts';
import type { Fix } from './quick-fix.ts';

export const declareConst: Fix<readonly [string, boolean]> = (
  [, othersChange],
  { span: name },
  { tree },
) => {
  if (othersChange) {
    return [];
  }
  const declaration =
    nodesAt(tree, name.start).findLast((node) => node.kind === 'VariableDeclaration') ??
    unreachable('A never-reassigned name stands outside a variable declaration.');
  const { start } = spanIn(tree, declaration.span);
  const keyword =
    codeTokensOf(tree).find((token) => token.kind === 'let' && token.span.start >= start) ??
    unreachable('A never-reassigned declaration has no let.');
  return [
    {
      kind: 'edits',
      title: "Declare it with 'const'",
      edits: [{ span: keyword.span, text: 'const' }],
    },
  ];
};
