/**
 * The fix for a call spelled through a function's alias: respell it as the formatter would, name
 * and argument labels together (alias-rewrites), or say why it can't be. The hint spans the
 * alias's name, which finds its occurrence.
 */

import { aliasOccurrencesOf, aliasRewriteOf } from '../../../compiler/alias-rewrites/index.ts';
import { checkerDiagnostics } from '../../../compiler/checker/diagnostics/index.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import type { Fix } from './quick-fix.ts';

export const respellAlias: Fix = (diagnostic, { program, module, tree }) => {
  const [name, target] = checkerDiagnostics.aliasSpelled.argumentsOf(diagnostic) ?? [];
  const use = aliasOccurrencesOf(program, module).find(
    (each) => spanIn(tree, each.name.span).start === diagnostic.span.start,
  );
  if (use === undefined) {
    return [];
  }
  const title = `Use '${target}' for '${name}'`;
  const rewrite = aliasRewriteOf(program, module, use);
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
