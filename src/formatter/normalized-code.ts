/**
 * A node's normalized code: the formatter's canonical text of it at no width limit, its comments
 * dropped and no line kept as written. What identifies code across builds is spelled from it
 * (docs/arch/architecture.md, "Persisted indexes have durable keys"): a nested function's key
 * when its type doesn't tell it apart (§6.1), a function's fingerprint and the positions inside it.
 *
 * - **The formatter is the one home of layout.** Reformatting, at any width, and every layout it
 *   rewrites (line breaks in brackets, a body on its header's line, clarifying parentheses, braces
 *   or rows) prints one text, while structure, as a statement moved out of a block, prints another.
 *   Rejected: the source text with its whitespace collapsed, which makes different code alike
 *   (`a\n-b` and `a-b`, a statement in or out of an `if`), so a fingerprint would miss a change;
 *   and a canonical rendering of our own from the tree, a second home of layout tied to the
 *   tree's shape. A formatter change can change normalized code, which refuses a restore and
 *   never misleads one.
 * - **What the formatter keeps as written goes**: blank lines, entries sharing a line, a template
 *   spanning lines (`Printer.keepsWrittenLines`). A template's text keeps its line breaks and
 *   indentation, which are its value.
 * - **What a head asserts goes** (`Printer.printsAssertions`): a type's `implements` clause is read
 *   by its own check alone and gives the type nothing (§8.2), so writing one, or dropping it,
 *   changes no code: no key and no fingerprint moves, and no snapshot is refused for it.
 * - **Printed alone.** A node's code is its own doc printed from column 0, so a function nested
 *   deeper, or moved, prints the same.
 * - **Spans by marks.** Each node's doc is printed between marks, private-use characters the source
 *   doesn't hold, which are dropped from the text and leave where each node stands in it
 *   (`spanOf`), so two nodes starting together (`f(x)`, `f(x).y`) stay apart. A node no printer
 *   prints through `Printer.print` has no span: one no text wrote, or a gap in the formatter.
 */

import { printer as docPrinter } from 'prettier/doc';
import type { SyntaxNode, SyntaxTree } from '../compiler/syntax/tree/index.ts';
import type { NodeOf } from '../compiler/syntax/tree/node.ts';
import { memo, SequenceMemo, weakly } from '../foundation/structures/memo/index.ts';
import { unreachable } from '../foundation/structures/unreachable.ts';
import type { Span } from '../foundation/text/span.ts';
import { codePrinter } from './format.ts';
import { placeholdersFor } from './layout/compact.ts';
import { tabWidth } from './layout/widths.ts';
import type { Printer } from './printer.ts';

/** A node's normalized code, and where each node under it stands in it (the banner). */
export interface NormalizedCode {
  readonly text: string;
  /**
   * `inner`'s span in `text`, `inner` standing under the node the code is of; undefined for a node
   * no printer printed by itself, which no text wrote (a name the parser added).
   */
  readonly spanOf: (inner: NodeOf<string>) => Span | undefined;
}

/** `node`'s normalized code in `tree` (the banner), computed once per node. */
export function normalizedCode(tree: SyntaxTree, node: SyntaxNode): NormalizedCode {
  return codes.get([tree, node], () => {
    const { printer, marks } = markedPrinterOf(tree);
    const printed = docPrinter.printDocToString(printer.print(node), {
      printWidth: Number.POSITIVE_INFINITY,
      tabWidth,
    }).formatted;
    const { text, spans } = unmarked(printed, marks);
    return {
      text,
      spanOf: (inner) => spans.get(marks.idOf(inner)),
    };
  });
}

const codes = new SequenceMemo<SyntaxTree | SyntaxNode, NormalizedCode>(weakly);

/** The characters marking a tree's printed nodes: an opening, a closing and the id's digits. */
interface Marks {
  readonly open: string;
  readonly close: string;
  readonly digits: readonly string[];
  readonly idOf: (node: NodeOf<string>) => number;
}

const digitCount = 16;

/** `tree`'s printer of normalized code, each node's doc between marks, made once per tree. */
function markedPrinterOf(tree: SyntaxTree): {
  readonly printer: Printer;
  readonly marks: Marks;
} {
  return memo(markedPrinters, tree, () => {
    const [open = '', close = '', ...digits] = placeholdersFor(tree.source.text, digitCount + 2);
    const ids = new Map<NodeOf<string>, number>();
    const idOf = (node: NodeOf<string>) => memo(ids, node, () => ids.size);
    const marks: Marks = { open, close, digits, idOf };
    const spelled = (id: number) =>
      [...id.toString(digitCount)].map((digit) => digits[Number.parseInt(digit, digitCount)] ?? '');
    const printer = codePrinter(tree, {
      opening: (node) => [open, ...spelled(idOf(node))],
      closing: () => close,
    });
    return { printer, marks };
  });
}

const markedPrinters = new WeakMap<
  SyntaxTree,
  { readonly printer: Printer; readonly marks: Marks }
>();

/** `printed` without its marks, and the span each marked node's first print takes in it. */
function unmarked(
  printed: string,
  { open, close, digits }: Marks,
): { readonly text: string; readonly spans: ReadonlyMap<number, Span> } {
  const spans = new Map<number, Span>();
  const opened: { readonly id: number; readonly start: number }[] = [];
  // Marks are private-use characters, single code units no pattern gives a meaning to.
  const mark = new RegExp(`${open}([${digits.join('')}]*)|${close}`, 'gu');
  let text = '';
  let after = 0;
  for (const match of printed.matchAll(mark)) {
    text += printed.slice(after, match.index);
    after = match.index + match[0].length;
    const [, spelledId] = match;
    if (spelledId === undefined) {
      const { id, start } = opened.pop() ?? unreachable('A closing mark without its opening.');
      if (!spans.has(id)) {
        spans.set(id, { start, end: text.length });
      }
    } else {
      const id = [...spelledId].reduce((sum, digit) => sum * digitCount + digits.indexOf(digit), 0);
      opened.push({ id, start: text.length });
    }
  }
  return { text: text + printed.slice(after), spans };
}
