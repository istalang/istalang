/**
 * What every check of a part reads (index.ts): the entry's scope, a type reached or why not, a
 * dictionary's slots, and a part looked up among its type's.
 */

import { type DictionaryItem, isSlot, type SlotRead } from '../../tables/dictionaries.ts';
import type { CodeFunction } from '../../tables/functions.ts';
import type { TypeDefinition, TypeReference } from '../../tables/types.ts';
import { outsideIssue } from '../references.ts';

/** What the parts' checks read: the entry's registers, the type table and the entry's dictionaries. */
export interface PartScope {
  readonly entry: CodeFunction;
  readonly types: readonly TypeDefinition[];
  /** The items of each dictionary of the entry; none for an entry that isn't shared. */
  readonly dictionaries: readonly (readonly DictionaryItem[])[];
}

/** A type reached, or why it isn't. */
export type Reached = { readonly type: TypeReference } | { readonly issue: string };

/**
 * Reads a slot of one dictionary of the entry, at one pass of its field loops; nothing where the
 * entry isn't shared, or the item is missing or of another kind, which index.ts reports.
 */
export type SlotReader = (read: SlotRead) => DictionaryItem | undefined;

/**
 * `operand` in one instance: its fixed form, or what `item` takes of its slot's item; undefined
 * where that item is missing or of another kind.
 */
export function inInstance<Fixed>(
  operand: Fixed | SlotRead,
  slots: SlotReader,
  item: (read: DictionaryItem) => Fixed | undefined,
): Fixed | undefined {
  if (!isSlot(operand)) {
    return operand;
  }
  const read = slots(operand);
  return read === undefined ? undefined : item(read);
}

/** `type` with its alias unfolded. */
export function unfolded(scope: PartScope, type: TypeReference): TypeReference {
  const entry = type.kind === 'named' ? scope.types[type.type] : undefined;
  return entry?.kind === 'alias' ? entry.type : type;
}

/** The entry `type` names once unfolded; undefined where it names none. */
export function entryOf(scope: PartScope, type: TypeReference): TypeDefinition | undefined {
  const reference = unfolded(scope, type);
  return reference.kind === 'named' ? scope.types[reference.type] : undefined;
}

/** Part `index` of `parts`, or why it is outside them (`of` names their owner). */
export function partAt<Part>(
  what: string,
  index: number,
  parts: readonly Part[],
  of: string,
): { readonly part: Part } | { readonly issue: string } {
  const issue = outsideIssue(what, index, parts.length, of);
  // `outsideIssue` is undefined exactly where `index` lands among `parts`.
  return issue === undefined ? { part: parts[index] as Part } : { issue };
}

export function counted(
  what: string,
  given: number,
  declared: number,
  of: string,
): Reached | undefined {
  return given === declared ? undefined : { issue: `${what} aren't ${of}'s ${String(declared)}.` };
}
