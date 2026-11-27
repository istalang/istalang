/**
 * A head's condition and its `:` (§11.1): `if`, `elif`, `while`, `for` and `match` read one
 * expression, then the `:` ending it. Where it is missing after a condition ending in a trailing
 * lambda (§6.5), the message says the `{` opened one, the habit Go, Rust and Swift bring, so
 * `if ready {` and `if a and ready {` read as written.
 */

import type { Lambda } from '../../../../syntax/expressions/closures/lambdas.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { Block } from '../../../../syntax/statements/index.ts';
import { parserDiagnostics } from '../../../diagnostics.ts';
import type { Parser } from '../../../parser.ts';
import { parseStatementBody } from './blocks.ts';

/**
 * The body after a head's condition and its `:` (§11.1), starting at `headerStart`, as a Block; a
 * condition ending in a trailing lambda says so where the `:` is missing.
 */
export function parseConditionBody(
  parser: Parser,
  headerStart: number,
  condition: Expression,
): Block {
  expectConditionEnd(parser, condition);
  return parseStatementBody(parser, headerStart);
}

/**
 * Expects the `:` ending a head's condition (§11.1), which `condition` precedes; where it is
 * missing after a condition ending in a trailing lambda, says the `{` opened one.
 */
export function expectConditionEnd(parser: Parser, condition: Expression): void {
  const trailing = trailingAtEnd(condition);
  if (parser.cursor.at(':') || trailing === undefined) {
    parser.expect(':');
    return;
  }
  parser.report(parserDiagnostics.conditionEndsInLambda(parser.textSpanOf(trailing.span)));
}

/**
 * The trailing lambda `condition` ends in, through the operators whose right operand ends it;
 * undefined where it ends in none.
 */
function trailingAtEnd(condition: Expression): Lambda | undefined {
  switch (condition.kind) {
    case 'Call':
      return condition.trailing;
    case 'Unary':
    case 'Await':
      return trailingAtEnd(condition.operand);
    case 'Binary':
      return trailingAtEnd(condition.right);
    case 'Range': {
      const end = condition.step ?? condition.end;
      return end === undefined ? undefined : trailingAtEnd(end);
    }
    default:
      return undefined;
  }
}
