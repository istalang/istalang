/** A slash literal constructs the std role's Regex from one positional String, exactly as its
 * written constructor does. A local type named Regex cannot capture the generated type name. */
import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { RegexLiteral } from '../../../syntax/expressions/literals/literals.ts';
import { synthesized } from '../../contexts/synthesized.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { stdName, stringOf, structLiteralOf } from './core-nodes.ts';
import type { Desugar } from './index.ts';

export const regexLiteral: Desugar<RegexLiteral> = {
  core(context, node) {
    const { span } = node;
    const origin = { sugar: node, role: 'regex' };
    const name = stdName(context, origin, wellKnown.regex, span);
    if (name === undefined) {
      context.report(checkerDiagnostics.missingStdModule(span, wellKnown.regex.module));
      return;
    }
    const value = stringOf(origin, span, node.pattern);
    const field = synthesized(origin, { kind: 'PositionalInitializer', span, value } as const);
    return structLiteralOf(origin, name, [field]);
  },
  wording: {},
};
