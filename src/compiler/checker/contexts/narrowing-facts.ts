/**
 * Narrowing’s facts (proposal 19): what the tests known to hold prove of the values they test.
 *
 * - A value is a path from a variable: its stored fields by name and tuple items by position, never
 *   by where they lie, which an instantiation may change. A field `"0"` and position 0 differ.
 * - Of a value of an enum, what is known is also which of its variants it may hold (`Known`): a
 *   variant is no type (§5.3), so this rides beside the type, which stays the enum.
 * - Facts are never kept past the check; a read records only what it read: its type, and the
 *   variants it may hold.
 */

import type { VariableEntity } from '../../binder/entities/variables.ts';
import type { Expression } from '../../syntax/expressions/index.ts';
import type { Identifier } from '../../syntax/tree/node.ts';
import type { Type } from '../types/type/index.ts';

/** A step from a value to a part of it: a stored field by name, or a tuple's item. */
export type PathStep =
  | { readonly kind: 'field'; readonly name: string }
  | { readonly kind: 'position'; readonly index: number };

/** A value narrowing can know of: a variable's, or a part of it a path of steps reaches. */
export interface ValuePath {
  readonly root: VariableEntity;
  readonly steps: readonly PathStep[];
}

/** The variants, by name, a value of an enum may hold. */
export type Variants = ReadonlySet<string>;

/**
 * What is known of a value: the type it holds, and where that is an enum, the variants it may hold
 * (proposal 19, Rule 3); any of them where `variants` is undefined.
 */
export interface Known {
  readonly type: Type;
  readonly variants?: Variants | undefined;
}

/**
 * What is known where checking stands: whether code there runs at all, and what is known of each
 * value, by its root and then its steps' key (constructs/narrowing/facts.ts).
 */
export interface Facts {
  readonly reachable: boolean;
  readonly known: ReadonlyMap<VariableEntity, ReadonlyMap<string, Known>>;
}

/** The facts after a condition: where it holds, and where it fails. */
export interface Outcomes {
  readonly whenTrue: Facts;
  readonly whenFalse: Facts;
}

/**
 * What a test proves of the value it tests where it holds (`whenTrue`), and where it fails
 * (`whenFalse`).
 */
export interface Proof {
  readonly whenTrue: Evidence;
  readonly whenFalse: Known;
}

/**
 * A test as checked: what it proves of the value it tests (`subject`), where it tests one, and the
 * value its operands' types fix, where they fix one.
 */
export interface NotedTest {
  readonly proven?: { readonly subject: Expression; readonly proof: Proof } | undefined;
  readonly decided?: boolean | undefined;
}

/**
 * What a pattern proves of a value where it matches: what is known of the value; of its parts it
 * tested, each by its steps from the value (`b is Box{v is Int}`: `.v` holds an `Int`); and the
 * names it binds to the value or a part of it, which hold what is known there (`as r`).
 */
export interface Evidence {
  readonly known: Known;
  readonly parts?: readonly PartProof[] | undefined;
  readonly bound?: readonly BoundPart[] | undefined;
}

/** A part of a tested value, by its steps from it, and what is known of it where the test holds. */
export interface PartProof extends Known {
  readonly steps: readonly PathStep[];
}

/**
 * A name a pattern binds where it matches: the variants it proves the part the name binds holds,
 * and whether that part is the whole value, so that what the test proves of it holds of the name.
 */
export interface BoundPart {
  readonly name: Identifier;
  readonly variants?: Variants | undefined;
  readonly whole: boolean;
}
