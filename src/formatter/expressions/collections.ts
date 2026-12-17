/**
 * Bracketed values: array and map literals and comprehensions (spec §3), on one line when they
 * fit, else broken inside their brackets. Laid out per line, they break however short, as a braced
 * block holding one alone lays it out (branches.ts). They grow long, so they keep their opening
 * bracket beside what stands before it: a header's `:`, a call's `(` or a block's `{`.
 */

import { builders } from 'prettier/doc';
import type { SyntaxNode } from '../../compiler/syntax/tree/index.ts';
import { type Handlers, handlerOf } from '../../foundation/structures/kind-table.ts';
import { hasComments } from '../layout/item-lines.ts';
import { commaList } from '../layout/lists.ts';
import type { Printer, Printers } from '../printer.ts';

const { group, indent, join, softline } = builders;

export type BracketedValue = Extract<
  SyntaxNode,
  { kind: 'ArrayLiteral' | 'MapLiteral' | 'Comprehension' | 'FieldComprehension' }
>;

interface Layout {
  /** Broken inside its brackets even when it fits on one line. */
  readonly perLine: boolean;
}

/** `items` of `node` in `[]`, its own comments printed after `[`. */
function list(
  printer: Printer,
  node: BracketedValue,
  items: readonly SyntaxNode[],
  { perLine }: Layout,
): builders.Doc {
  const inside = printer.dangling(node);
  return commaList(printer, items, { open: '[', close: ']', inside, trailingComma: '', perLine });
}

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
const layouts: Handlers<Printer, BracketedValue, [Layout], builders.Doc> = {
  ArrayLiteral: (printer, node, layout) => list(printer, node, node.elements, layout),
  MapLiteral: (printer, node, layout) =>
    node.entries.length === 0
      ? group(['[', indent(printer.dangling(node)), softline, ':]'])
      : list(printer, node, node.entries, layout),
  Comprehension: (printer, node, layout) =>
    comprehension(printer, node, layout, [
      join(
        ', ',
        node.targets.map((target) => printer.print(target)),
      ),
      ' in ',
      printer.print(node.iterable),
      node.condition === undefined ? '' : [' if ', printer.print(node.condition)],
    ]),
  FieldComprehension: (printer, node, layout) =>
    comprehension(printer, node, layout, printer.print(node.header)),
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/** `[for <head>: <body>]`, broken before `for` and before `]` when it breaks. */
function comprehension(
  printer: Printer,
  node: Extract<BracketedValue, { kind: 'Comprehension' | 'FieldComprehension' }>,
  { perLine }: Layout,
  head: builders.Doc,
): builders.Doc {
  return group(
    [
      '[',
      indent([printer.dangling(node), softline, 'for ', head, ': ', printer.print(node.body)]),
      softline,
      ']',
    ],
    { shouldBreak: perLine },
  );
}

export function isBracketedValue(node: SyntaxNode): node is BracketedValue {
  return Object.hasOwn(layouts, node.kind);
}

/**
 * The bracketed value `statement` is, with no comment or annotation around it, which would stand
 * between the value and what it hugs.
 */
export function huggedValue(printer: Printer, statement: SyntaxNode): BracketedValue | undefined {
  if (
    statement.kind !== 'ExpressionStatement' ||
    !isBracketedValue(statement.expression) ||
    (statement.annotations?.length ?? 0) > 0 ||
    hasComments(printer, statement) ||
    hasComments(printer, statement.expression)
  ) {
    return undefined;
  }
  return statement.expression;
}

/** `node` broken inside its brackets, one item per line, however short. */
export function collectionPerLine(printer: Printer, node: BracketedValue): builders.Doc {
  return handlerOf(layouts, node)(printer, node, { perLine: true });
}

const fitting = (printer: Printer, node: BracketedValue): builders.Doc =>
  handlerOf(layouts, node)(printer, node, { perLine: false });

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
export const collectionPrinters: Printers<BracketedValue> = {
  ArrayLiteral: fitting,
  MapLiteral: fitting,
  Comprehension: fitting,
  FieldComprehension: fitting,
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.
