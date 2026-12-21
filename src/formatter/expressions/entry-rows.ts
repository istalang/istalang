/**
 * The entries of an indented value on the lines they were written on (spec §3.2): `, ` between those
 * sharing one, and one blank line where the source had any between two lines.
 */

import { builders } from 'prettier/doc';
import type { SyntaxNode } from '../../compiler/syntax/tree/index.ts';
import { extentIn } from '../../compiler/syntax/tree/traversal.ts';
import { lineMapOf } from '../../foundation/text/line-map.ts';
import { blankBetween } from '../layout/item-lines.ts';
import type { Printer } from '../printer.ts';

const { join } = builders;

/**
 * `entries` on the lines they were written on, `newline` between two lines: a hard line, or one
 * that breaks no group, for a form only a broken group prints.
 */
export function entryRows(
  printer: Printer,
  entries: readonly SyntaxNode[],
  newline: builders.Doc,
): builders.Doc {
  const rows: SyntaxNode[][] = [];
  for (const entry of entries) {
    const row = rows.at(-1);
    const last = row?.at(-1);
    if (row !== undefined && last !== undefined && sharesLine(printer, last, entry)) {
      row.push(entry);
    } else {
      rows.push([entry]);
    }
  }
  return rows.map((row, index) => {
    const printed = join(
      ', ',
      row.map((entry) => printer.print(entry)),
    );
    const above = rows[index - 1]?.at(-1);
    const [first] = row;
    if (above === undefined || first === undefined) {
      return printed;
    }
    return [newline, blankBetween(printer, above, first) ? newline : '', printed];
  });
}

/** Whether `next` starts on the line `entry` ends on: written after it, `,` between. */
function sharesLine(printer: Printer, entry: SyntaxNode, next: SyntaxNode): boolean {
  return startsOnLineOf(printer, next, entry, 'end');
}

/**
 * Whether `node` was written starting on the line `other` starts or ends on (`end`), comments
 * left out; never where the printed text keeps no written lines (`Printer.keepsWrittenLines`).
 */
export function startsOnLineOf(
  printer: Printer,
  node: SyntaxNode,
  other: SyntaxNode,
  end: 'start' | 'end',
): boolean {
  const lineAt = (offset: number) => lineMapOf(printer.tree.source).positionAt(offset).line;
  return (
    printer.keepsWrittenLines &&
    lineAt(extentIn(printer.tree, other)[end]) === lineAt(extentIn(printer.tree, node).start)
  );
}
