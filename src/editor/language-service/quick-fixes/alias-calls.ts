/**
 * The fix for a call spelled through a function's alias: respell it as the formatter would, name
 * and argument labels together (alias-rewrites), or say why it can't be. The hint spans the
 * alias's name, which finds its occurrence.
 */

import { aliasOccurrenceAt, aliasRewriteOf } from '../../../compiler/alias-rewrites/index.ts';
import { checkerOf } from '../../../compiler/compile.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { Fix } from './quick-fix.ts';

export const respellAlias: Fix<readonly [string, string]> = (
  [name, target],
  { span },
  { program, module, tree },
) => {
  const checker = checkerOf(program);
  const use =
    aliasOccurrenceAt(checker, module, span.start) ??
    unreachable(`An alias hint at ${span.start} names no alias occurrence.`);
  const title = `Use '${target}' for '${name}'`;
  const rewrite = aliasRewriteOf(checker, module, use);
  return [
    rewrite.kind === 'refused'
      ? { kind: 'refused', title, reason: rewrite.reason }
      : {
          kind: 'edits',
          title,
          edits: [...rewrite.replacements].map(([node, text]) => ({
            span: spanIn(tree, node.span),
            text,
          })),
        },
  ];
};
