/**
 * The expressions with bodies: braced blocks, `if`, `match` and `select` (spec §11.1, §15.4).
 *
 * An `if` chain's `elif` and `else` stand at the indentation of the line the `if` starts on, which
 * is where a line break puts them (parser/grammar/layout/). The chain, a statement or a value,
 * stays on one line when it fits a compressed form's width (../layout/compact.ts), as `const size =
 * if n < 10: "small" else: "large"` does; else each clause starts a line.
 *
 * A braced block is one line, `{ a; b }`, only with two items or more, none opening a body: one
 * item needs no braces on one line (§10.1), and a `;` can't follow a one-line body.
 *
 * A braced block whose one item is a bracketed value (an array, a map or a comprehension), with no
 * comment or annotation between their brackets, hugs it, `{[` and `]}`, broken inside however
 * short: such a block builds a list of children, as a trailing lambda building a tree does, which
 * reads as one per line. Other bracketed values keep to one line when they fit.
 */

import { builders } from 'prettier/doc';
import type { ConditionalBranch, If } from '../../compiler/syntax/expressions/control/index.ts';
import type { Expression, ExpressionPart } from '../../compiler/syntax/expressions/index.ts';
import type { Block } from '../../compiler/syntax/statements/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { body, indentedBody, opensBody } from '../layout/bodies.ts';
import { compactGroup } from '../layout/compact.ts';
import { hasComments } from '../layout/item-lines.ts';
import type { Printer, Printers } from '../printer.ts';
import { type BracketedValue, collectionPerLine, huggedValue } from './collections.ts';

const { group, hardline, ifBreak, indent, join, line, softline } = builders;

type BranchKind = Extract<
  Expression | ExpressionPart,
  {
    kind:
      | 'BlockExpression'
      | 'If'
      | 'ConditionalBranch'
      | 'ElseClause'
      | 'Match'
      | 'MatchCase'
      | 'Select'
      | 'SelectCase';
  }
>;

function branch(printer: Printer, keyword: string, node: ConditionalBranch): builders.Doc {
  return printer.withComments(
    node,
    compactGroup([keyword, ' ', printer.print(node.condition), ':', body(printer, node.body)]),
  );
}

/** An `if` chain, on one line when it fits a compressed form's width, else a clause per line. */
function ifChain(printer: Printer, node: If): builders.Doc {
  const clauses = node.branches.map((each, index) =>
    branch(printer, index === 0 ? 'if' : 'elif', each),
  );
  const elseClause = node.elseClause === undefined ? [] : [printer.print(node.elseClause)];
  return compactGroup(join(line, [...clauses, ...elseClause]));
}

/**
 * `block` in braces: `{}` empty; several statements on one line, `;` between, where they fit, else
 * one per line; one opening a body on lines of its own; one bracketed value hugged, `{[` and `]}`;
 * any other alone as `alone` prints it after the opening brace.
 */
export function bracedBlock(
  printer: Printer,
  block: Block,
  alone: (opening: builders.Doc) => builders.Doc,
): builders.Doc {
  const { statements } = block;
  if (statements.length === 0) {
    const inside = printer.dangling(block);
    return inside === '' ? '{}' : group(['{', indent(inside), softline, '}']);
  }
  const opening = ['{', printer.dangling(block)];
  if (statements.some(opensBody)) {
    return onOwnLines(printer, block, opening);
  }
  const hugged = huggedItem(printer, block);
  if (hugged !== undefined) {
    return ['{', collectionPerLine(printer, hugged), '}'];
  }
  if (statements.length === 1) {
    return alone(opening);
  }
  const items = printer.withComments(
    block,
    join(
      [ifBreak('', ';'), line],
      statements.map((statement) => printer.print(statement)),
    ),
  );
  return compactGroup([opening, indent([line, items]), line, '}']);
}

/**
 * `block`'s one item when it is a bracketed value its braces hug: nothing but the value between
 * them, so printing the value alone leaves out no comment.
 */
function huggedItem(printer: Printer, block: Block): BracketedValue | undefined {
  const [statement, ...rest] = block.statements;
  if (
    statement === undefined ||
    rest.length > 0 ||
    printer.hasDangling(block) ||
    hasComments(printer, block)
  ) {
    return undefined;
  }
  return huggedValue(printer, statement);
}

/** `block`'s statements between `opening` and `}`, each on a line of its own. */
function onOwnLines(printer: Printer, block: Block, opening: builders.Doc): builders.Doc {
  return [opening, indent([hardline, printer.print(block)]), hardline, '}'];
}

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
export const branchPrinters: Printers<BranchKind> = {
  BlockExpression: (printer, node) =>
    bracedBlock(printer, node.block, (opening) => onOwnLines(printer, node.block, opening)),
  If: (printer, node) => ifChain(printer, node),
  ConditionalBranch: () =>
    unreachable('A branch prints with its if chain, which knows its keyword.'),
  ElseClause: (printer, node) => compactGroup(['else:', body(printer, node.body)]),
  Match: (printer, node) => [
    'match ',
    printer.print(node.subject),
    ':',
    indentedBody(printer, undefined, node.cases),
  ],
  MatchCase: (printer, node) =>
    compactGroup([
      'case ',
      printer.print(node.pattern),
      node.guard === undefined ? '' : [' if ', printer.print(node.guard)],
      ':',
      body(printer, node.body),
    ]),
  Select: (printer, node) => [
    node.awaits ? 'await select:' : 'select:',
    printer.dangling(node),
    indentedBody(printer, undefined, [
      ...node.cases,
      ...(node.elseClause === undefined ? [] : [node.elseClause]),
    ]),
  ],
  SelectCase: (printer, node) =>
    compactGroup([
      'case ',
      printer.print(node.future),
      node.binding === undefined ? '' : [' as ', printer.print(node.binding)],
      ':',
      body(printer, node.body),
    ]),
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.
