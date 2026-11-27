/** Display selected alias targets immediately. Check only occurrences covered by an explicit fix request. */
import { aliasOccurrencesOf, aliasRewriteOf } from '../../compiler/alias-rewrites/index.ts';
import type { ModuleId } from '../../compiler/program/module-ids.ts';
import type { Program } from '../../compiler/program/program.ts';
import { spanIn } from '../../compiler/syntax/tree/positions.ts';
import type { Span } from '../../foundation/text/span.ts';

export function aliasSpellings(program: Program, module: ModuleId) {
  const tree = program.modules.get(module)?.tree;
  return tree === undefined
    ? []
    : aliasOccurrencesOf(program, module).map((use) => ({
        span: spanIn(tree, use.name.span),
        message: `'${use.name.text}' is an alias for '${use.target.name.text}'.`,
        use,
      }));
}

export function aliasFixesIn(program: Program, module: ModuleId, selection: Span) {
  const tree = program.modules.get(module)?.tree;
  if (!tree) {
    return [];
  }
  return aliasSpellings(program, module)
    .filter(({ span }) => span.start <= selection.end && selection.start <= span.end)
    .map(({ use }) => {
      const fix = aliasRewriteOf(program, module, use);
      return {
        name: use.name.text,
        target: use.target.name.text,
        refusal: fix.kind === 'refused' ? fix.reason : undefined,
        edits:
          fix.kind === 'rewrite'
            ? [...fix.replacements].map(([node, text]) => ({ span: spanIn(tree, node.span), text }))
            : [],
      };
    });
}
