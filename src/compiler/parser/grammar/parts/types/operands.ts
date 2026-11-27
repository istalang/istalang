/** A call-like type operator's operands, `any(X)` and `keyof(S)` (§8.3, §5.2), which take exactly one. */

import type { Invalid } from '../../../../syntax/tree/node.ts';
import { parserDiagnostics } from '../../../diagnostics.ts';
import type { Parser } from '../../../parser.ts';
import { parseDelimited } from '../../layout/lists.ts';

/**
 * The operands `parseOperand` reads between a call-like type operator's parentheses, at the `(`.
 * Other than one is reported from `start`, its word, suggesting what `suggest` makes of them.
 */
export function parseOperands<Operand>(
  parser: Parser,
  start: number,
  parseOperand: () => Operand,
  suggest: (operands: readonly (Operand | Invalid)[]) => string,
): readonly (Operand | Invalid)[] {
  const operands = parseDelimited(parser, '(', parseOperand).items;
  if (operands.length !== 1) {
    parser.report(
      parserDiagnostics.operatorOperands(parser.textSpanFrom(start), suggest(operands)),
    );
  }
  return operands;
}
