/**
 * Trailing lambdas (§6.5), printed after the head of the call they are given to: the block form in
 * braces, on one line where it fits; the short form as written, its one call; the declared form as
 * any lambda.
 *
 * A call's `()` holding nothing, and no comment, is left out before its trailing lambda, `g { … }`,
 * where the head reads the same without it, as the parser's rule says (`readsWithoutParentheses`).
 */

import { builders } from 'prettier/doc';
import type { Call } from '../../compiler/syntax/expressions/calls/index.ts';
import { readsWithoutParentheses } from '../../compiler/syntax/expressions/calls/readings.ts';
import type { BlockLambda } from '../../compiler/syntax/expressions/closures/lambdas.ts';
import type { Printer } from '../printer.ts';
import { bracedBlock } from './branches.ts';

const { group, indent, line } = builders;

/** What follows `node`'s head: its trailing lambda, after a space; nothing where it has none. */
export function trailingDoc(printer: Printer, node: Call): builders.Doc {
  return node.trailing === undefined ? '' : [' ', printer.print(node.trailing)];
}

/** Whether `node`'s empty `()` is left out before its trailing lambda. */
export function leavesOutParentheses(printer: Printer, node: Call): boolean {
  return (
    node.trailing !== undefined && printer.dangling(node) === '' && readsWithoutParentheses(node)
  );
}

/** A block lambda: its braces, or the one call of the short form. */
export function blockLambdaDoc(printer: Printer, node: BlockLambda): builders.Doc {
  const [statement] = node.body.statements;
  if (node.form === 'short' && statement?.kind === 'ExpressionStatement') {
    return printer.print(statement.expression);
  }
  return bracedBlock(printer, node.body, (opening) =>
    group([opening, indent([line, printer.print(node.body)]), line, '}']),
  );
}
