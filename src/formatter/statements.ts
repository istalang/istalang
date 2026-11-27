/**
 * Statements and blocks (spec §7.1, §10.1, §16). A block's statements stand one per line: `;` parts
 * statements only inside braces (expressions/branches.ts), so a block never prints them on one
 * line.
 *
 */

import { builders } from 'prettier/doc';
import type { Block, Statement } from '../compiler/syntax/statements/index.ts';
import type { SyntaxNode } from '../compiler/syntax/tree/index.ts';
import type { Identifier } from '../compiler/syntax/tree/node.ts';
import { opened } from './expressions/indented-values.ts';
import { annotated, body } from './layout/bodies.ts';
import { compactGroup } from './layout/compact.ts';
import { itemLines } from './layout/item-lines.ts';
import type { Printer, Printers } from './printer.ts';

const { join } = builders;

type StatementKind = Exclude<Statement | Block, { kind: 'FunctionDeclaration' }>;

function label(printer: Printer, name: Identifier | undefined): builders.Doc {
  return name === undefined ? '' : [printer.print(name), ': '];
}

function jump(printer: Printer, keyword: string, target: SyntaxNode | undefined): builders.Doc {
  return target === undefined ? keyword : opened(printer, keyword, target);
}

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
export const statementPrinters: Printers<StatementKind> = {
  Block: (printer, node) => itemLines(printer, node.statements),
  ExpressionStatement: (printer, node) => annotated(printer, node, printer.print(node.expression)),
  VariableDeclaration: (printer, node) =>
    annotated(printer, node, [
      node.isTransient ? 'transient ' : '',
      node.isMutable ? 'let ' : 'const ',
      join(
        ', ',
        node.targets.map((target) => printer.print(target)),
      ),
      node.type === undefined ? '' : [': ', printer.print(node.type)],
      ' ',
      opened(printer, '=', node.initializer),
    ]),
  Assignment: (printer, node) =>
    annotated(printer, node, [
      join(
        ', ',
        node.targets.map((target) => printer.print(target)),
      ),
      ' ',
      opened(printer, node.operator, node.value),
    ]),
  Return: (printer, node) => annotated(printer, node, jump(printer, 'return', node.value)),
  Break: (printer, node) => annotated(printer, node, jump(printer, 'break', node.label)),
  Continue: (printer, node) => annotated(printer, node, jump(printer, 'continue', node.label)),
  For: (printer, node) =>
    annotated(
      printer,
      node,
      compactGroup([
        label(printer, node.label),
        'for ',
        join(
          ', ',
          node.targets.map((target) => printer.print(target)),
        ),
        ' in ',
        printer.print(node.iterable),
        ':',
        body(printer, node.body),
      ]),
    ),
  FieldLoop: (printer, node) =>
    annotated(
      printer,
      node,
      compactGroup([
        label(printer, node.label),
        'for ',
        printer.print(node.header),
        ':',
        body(printer, node.body),
      ]),
    ),
  While: (printer, node) =>
    annotated(
      printer,
      node,
      compactGroup([
        label(printer, node.label),
        'while ',
        printer.print(node.condition),
        ':',
        body(printer, node.body),
      ]),
    ),
  Drop: (printer, node) => annotated(printer, node, ['drop ', printer.print(node.value)]),
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.
