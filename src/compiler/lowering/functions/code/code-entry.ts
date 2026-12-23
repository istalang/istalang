/**
 * The one builder of a code entry (definition/tables/functions.ts): what a function's lowering and
 * synthesized code each wrote, with the header, mode, parameters and captures that make it an
 * entry, so the two can't assemble the entry apart.
 */

import { keptAt } from '../../../../definition/analysis/kept.ts';
import type { CodeMode } from '../../../../foundation/language/well-known/marks.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { UnfoldedCode } from '../../tables/folding/unfolded.ts';
import type { DefinitionTables, EntryHeader } from '../../tables/tables.ts';
import type { CodeWriter } from './code-writer.ts';
import type { LazyKey } from './register-keys.ts';

/** What makes written code an entry: where it is and how it is called. */
interface CodeEntryShape {
  readonly header: EntryHeader;
  readonly mode: CodeMode;
  /** Whether each parameter has a default, which the entry's prologue computes (§6.1). */
  readonly parameters: readonly { readonly hasDefault: boolean }[];
  /** The names of what its closure carries, in order. */
  readonly captures: readonly string[];
  /** Where its epilogues stand. */
  readonly span: AnchoredSpan;
  /**
   * Whether lowering built its code with no body behind it (synthesized code, a built entry): a
   * register nothing named is keyed by its number then, the toolchain's code being the same in
   * every program. Code written from a body names every register it keeps.
   */
  readonly built?: true;
  /**
   * The fingerprint of an ista entry written from a body (checker/rules/durable-keys/); a built
   * one's is taken of its finished code (tables/keys/lowered-fingerprints.ts).
   */
  readonly fingerprint?: bigint;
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
  const { header, mode, parameters, captures, span, built, fingerprint } = shape;
  const { registers, keys, instructions, spans, items } = code.finish(
    tables.treeAt(header.module),
    span,
  );
  const written: UnfoldedCode = {
    kind: 'code',
    ...header,
    mode,
    parameters: parameters.map(({ hasDefault }) => ({ hasDefault })),
    captures: [...captures],
    registers,
    instructions,
    spans,
    ...(items === undefined ? {} : { items }),
    ...(fingerprint === undefined ? {} : { fingerprint }),
  };
  const numbered = (register: number) => (built ? () => `#r${String(register)}` : undefined);
  return withKeys(
    written,
    keys.map((key, register) => key ?? numbered(register)),
  );
}

/**
 * `entry` with each `park` keeping what its code goes on to need (definition/analysis/kept.ts),
 * each register by the key `keys` names it by, and each transient shared by its register's key; a
 * register kept or shared with no key is a bug in lowering.
 */
function withKeys(entry: UnfoldedCode, keys: readonly (LazyKey | undefined)[]): UnfoldedCode {
  if (!entry.instructions.some((each) => each.kind === 'park' || each.kind === 'transient')) {
    return entry;
  }
  const kept = keptAt(entry);
  const keyOf = (register: number, site: string): string => {
    const key = keys[register];
    if (key !== undefined) {
      return key();
    }
    return unreachable(`${entry.name} parks at ${site} keeping r${String(register)} unnamed.`);
  };
  const instructions = entry.instructions.map((each, at) => {
    switch (each.kind) {
      case 'park':
        return {
          ...each,
          keeps: kept(at).map((register) => ({ register, key: keyOf(register, each.site) })),
        };
      case 'transient':
        return { ...each, key: keyOf(each.dst, 'a transient') };
      default:
        return each;
    }
  });
  return { ...entry, instructions };
}
