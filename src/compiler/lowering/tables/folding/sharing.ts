/**
 * What sharing one instruction among a fold's members reads (operands.ts): each member's scope, the
 * instance each entry folded into, where a slot goes, and when members' operands are alike. A
 * class's members are instances (index.ts); a field loop's passes are members too (field-loops/).
 */

import { encodeJson } from '../../../../definition/formats/codec.ts';
import type { FunctionId } from '../../../../definition/table-ids.ts';
import type { DictionaryItem, SlotRead } from '../../../../definition/tables/dictionaries.ts';
import type { CodeFunction } from '../../../../definition/tables/functions.ts';
import type { InstanceReference } from '../../../../definition/tables/instance-reference.ts';
import type { TypeDefinition } from '../../../../definition/tables/types.ts';

/** What the entry an instruction stands in reads of its program. */
export interface MemberScope {
  readonly entry: Pick<CodeFunction, 'registers' | 'captures'>;
  readonly types: readonly TypeDefinition[];
}

/** An item code reads for one instance or one pass: neither a field loop's per pass nor an extern's type. */
export type PassItem = Exclude<DictionaryItem, { readonly kind: 'passes' | 'signatureType' }>;

/** What sharing one instruction among a class's members reads, and where it puts a slot. */
export interface Sharing {
  /**
   * The members, their shared entry's first, each with the index it was lowered at; a field loop's
   * passes, which are no entries, with none.
   */
  readonly members: readonly (MemberScope & { readonly index: FunctionId | undefined })[];
  /** The instance an entry folded into, or the entry itself where it didn't. */
  readonly instanceOf: (entry: FunctionId) => InstanceReference;
  /** The slot holding each member's item, by member. */
  readonly slot: (items: readonly PassItem[]) => SlotRead;
  /**
   * Whether the members' `values` are one the shared entry holds alike, needing no slot: a
   * class's where they are equal (`allAlike`); never a loop's passes', so that instances whose
   * passes differ in what they read and those whose passes don't share one shape.
   */
  readonly alike: (values: readonly unknown[]) => boolean;
  /**
   * Whether every shared struct's cell states its type, as a snapshot persists it, not only one
   * whose type declares a `dispose` (definition/analysis/instance-makers.ts).
   */
  readonly typesCells: boolean;
}

/** Whether `values` are alike, part for part: each read as canonical text once. */
export function allAlike(values: readonly unknown[]): boolean {
  const [first, ...others] = values;
  if (others.every((each) => each === first)) {
    return true;
  }
  const texts = values.map((each) => (each === undefined ? undefined : encodeJson(each)));
  return texts.every((each) => each === texts[0]);
}
