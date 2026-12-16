/**
 * What a match a system makes is (system/index.ts): an argument's, the expected type's or a
 * receiver's, the construct making it, and what its given type was written as. Binding reads it to
 * say where each bound it gives comes from (system/bounding/binding.ts, variable-bounds.ts
 * `BoundRole`).
 */

import type { NumericSource } from '../../../syntax/expressions/literals/numbers.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { LiteralType, VariableSite } from '../type/index.ts';
import type { Inference } from './infer.ts';
import type { BoundSource } from './variable-bounds.ts';
import type { CallVariables } from './variables.ts';

/** Where an inference stands: its call's site, and the system it infers in. */
export interface InferenceSite {
  /** The site its variables stand at (variables.ts): a call's, an agreement's, or none. */
  readonly site?: VariableSite | undefined;
  /**
   * A scope's inference, whose system this one's copies, so probing leaves it as it is
   * (`commitTo`).
   */
  readonly copying?: Inference | undefined;
  /** Whether `copying` is lent to it, owning its variables until it hands them back. */
  readonly lent?: boolean | undefined;
  /** Whether a use a body's local refuses is noted rather than failing (system/index.ts). */
  readonly notesConflictingUses?: boolean | undefined;
}

/**
 * The match being made: what gives the bounds it makes, the construct making it, whose own
 * variables it gives what they are given and the others what consumes them (variable-bounds.ts
 * `BoundRole`), and what its given type was written as, if it reads as more.
 */
export type Matching = MatchingSite &
  (
    | {
        /** A construct's `match`. */
        readonly source: 'match';
        /** Whether it is a method's receiver's, which gives the callee's own variables exactly. */
        readonly isReceiver: boolean;
      }
    | {
        /** The expected type's advice, or one relating two bounds a condition's relation handed on. */
        readonly source: Extract<BoundSource, 'expected' | 'related'>;
      }
  );

/** Whether `matching` is a method's receiver's (`Matching`). */
export function isReceiverMatch(matching: Matching): boolean {
  return matching.source === 'match' && matching.isReceiver;
}

/** What any match carries beside its source. */
interface MatchingSite {
  readonly by: CallVariables | undefined;
  readonly written: Written | undefined;
  readonly numeric?: NumericSource | undefined;
  /** The use written in the code the match is for, which the bounds it gives record (`Bound`). */
  readonly site?: NodeOf<string> | undefined;
}

/** The expected type's match, which advises whatever construct it bounds. */
export const expectedMatch: Matching = { source: 'expected', by: undefined, written: undefined };

/** What a given type was written as, which settling reads it by (§4.2, §5.2). */
export type Written =
  /** A literal, given as its base: its literal type, fresh, for settling to widen. */
  | { readonly kind: 'literal'; readonly literal: LiteralType }
  /**
   * A struct literal of items, given as its anonymous struct, which builds a struct its fields
   * give.
   */
  | { readonly kind: 'anonymousStruct' }
  /** An item of a collection literal whose items agree on no one type (`LowerBound.isApart`). */
  | { readonly kind: 'apart' };
