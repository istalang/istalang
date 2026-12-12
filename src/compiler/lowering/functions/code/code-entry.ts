/**
 * The one builder of a code entry (definition/tables/functions.ts): what a function's lowering and
 * synthesized code each wrote, with the header, mode, parameters and captures that make it an
 * entry, so the two can't assemble the entry apart.
 */

import type { CodeMode } from '../../../../foundation/language/well-known/marks.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { UnfoldedCode } from '../../tables/folding/unfolded.ts';
import type { DefinitionTables, EntryHeader } from '../../tables/tables.ts';
import type { CodeWriter } from './code-writer.ts';

/** What makes written code an entry: where it is and how it is called. */
interface CodeEntryShape {
  readonly header: EntryHeader;
  readonly mode: CodeMode;
  /** Whether each parameter has a default, which the entry's prologue computes (§6.1). */
  readonly parameters: readonly { readonly hasDefault: boolean }[];
  readonly captures: number;
  /** Where its epilogues stand. */
  readonly span: AnchoredSpan;
}

/**
 * The entry of the code `code` wrote, shaped as `shape` says; its instructions' spans point into
 * the tree of its header's module, which `tables` hold.
 */
export function codeEntry(
  code: CodeWriter,
  shape: CodeEntryShape,
  tables: Pick<DefinitionTables, 'treeAt'>,
): UnfoldedCode {
  const { header, mode, parameters, captures, span } = shape;
  const { registers, instructions, spans, items } = code.finish(tables.treeAt(header.module), span);
  return {
    kind: 'code',
    ...header,
    mode,
    parameters: parameters.map(({ hasDefault }) => ({ hasDefault })),
    captures,
    registers,
    instructions,
    spans,
    ...(items === undefined ? {} : { items }),
  };
}
