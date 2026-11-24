/**
 * What a match a system makes is (system/index.ts): an argument's, the expected type's or a
 * receiver's, the construct making it, and what its given type was written as. Binding reads it to
 * say where each bound it gives comes from (binding.ts, variable-bounds.ts `BoundRole`).
 */

import type { NumericSource } from '../../../syntax/expressions/literals/numbers.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { LiteralType } from '../type/index.ts';
import type { Inference } from './infer.ts';
import type { BoundRole } from './variable-bounds.ts';
import type { CallVariables } from './variables.ts';

/** Where an inference stands: its call's site, and the system it infers in. */
export interface InferenceSite {
  /** The call's own site, which its variables stand at (variables.ts). */
  readonly site?: NodeOf<string> | undefined;
  /** A scope's inference, whose system this one's copies, so probing leaves it as it is (`commitTo`). */
  readonly copying?: Inference | undefined;
  /** Whether a use a body's local refuses is noted rather than failing (system/index.ts). */
  readonly notesConflictingUses?: boolean | undefined;
}

/** What a match is: an argument's, the expected type's, or a method's receiver's. */
export type MatchKind = 'argument' | 'expected' | 'receiver';

/**
 * The match being made: what it is, the construct making it, whose own variables it gives what
 * they are given and the others what consumes them (variable-bounds.ts `BoundRole`), and what its
 * given type was written as, if it reads as more.
 */
export interface Matching {
  readonly kind: MatchKind;
  readonly by: CallVariables | undefined;
  readonly written: Written | undefined;
  readonly numeric?: NumericSource | undefined;
  /** The use written in the code the match is for, which the bounds it gives record (`Bound`). */
  readonly site?: NodeOf<string> | undefined;
}

/** The expected type's match, which advises whatever construct it bounds. */
export const expectedMatch: Matching = { kind: 'expected', by: undefined, written: undefined };

/** What a given type was written as, which settling reads it by (§4.2, §5.2). */
export type Written =
  /** A literal, given as its base: its literal type, fresh, for settling to widen. */
  | { readonly kind: 'literal'; readonly literal: LiteralType }
  /** A struct literal of items, given as its shape, which builds a struct its fields give. */
  | { readonly kind: 'shape' }
  /** An item of a collection literal whose items agree on no one type (`LowerBound.isApart`). */
  | { readonly kind: 'apart' };

/**
 * The match relating two of a variable's bounds makes, as their `role` says (bounds.ts
 * `relatingOf`): the expected type's where either advises, else one made by the construct whose
 * match made the bound above.
 */
export function relatingMatch({ advice, by }: BoundRole): Matching {
  return advice ? expectedMatch : { kind: 'argument', by, written: undefined };
}
