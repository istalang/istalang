/**
 * Narrowing's contract (proposal 19, docs/work/narrowing/design.md): what the tests known to hold
 * where checking stands prove of the values they test, as the constructs checking a body read and
 * extend it. The operations and the state are rules/narrowing/; the body wires them.
 *
 * - Facts flow forward as checking goes, as an immutable value: a construct computes its parts'
 *   facts from its own and its tests' outcomes, and leaving it returns to the facts before it. A
 *   check postponed captures them with the rest of its place (`here`).
 * - A value is a path from a variable: its stored fields by name and tuple items by position, never
 *   by where they lie, which an instantiation may change. A field `"0"` and position 0 differ.
 * - Facts are never kept past the check; a read records only the type it read.
 */

import type { VariableEntity } from '../../binder/entities.ts';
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

/**
 * What is known where checking stands: whether code there runs at all, and the type each known
 * value holds, by its root and then its steps' key (rules/narrowing/facts.ts).
 */
export interface Facts {
  readonly reachable: boolean;
  readonly known: ReadonlyMap<VariableEntity, ReadonlyMap<string, Type>>;
}

/** The facts after a condition: where it holds, and where it fails. */
export interface Outcomes {
  readonly whenTrue: Facts;
  readonly whenFalse: Facts;
}

/** What a test proves of the value it tests: its type where the test holds, and where it fails. */
export interface Proof {
  readonly whenTrue: Type;
  readonly whenFalse: Type;
}

/** The facts of the body being checked, as its constructs read and extend them. */
export interface Narrowing {
  /** The facts where checking stands. */
  readonly current: Facts;
  /** Runs `work` where `facts` hold, then returns to the facts before it. */
  readonly within: <Result>(facts: Facts, work: () => Result) => Result;
  /**
   * The type `read`, a read of `variable`, declared as `declared`, reads as where checking stands:
   * what the facts know of it, the read recorded as narrowed, else `declared`.
   */
  readonly readAs: (read: Identifier, variable: VariableEntity, declared: Type) => Type;
  /** Notes that `test`, just checked, proves `proof` of `subject`, where it tests a known value. */
  readonly recordTest: (test: Expression, subject: Expression, proof: Proof) => void;
  /**
   * Checks `condition` by `check` where the current facts hold, and gives its outcomes: what its
   * tests, or the `not`, `and` and `or` composing them, noted; the current facts both ways where
   * it noted none.
   */
  readonly outcomes: (condition: Expression, check: () => void) => Outcomes;
  /** Notes `outcomes` as `condition`'s, just checked, which composes its parts' own. */
  readonly recordOutcomes: (condition: Expression, outcomes: Outcomes) => void;
  /** What holds wherever any of `routes` leads: the routes that run, joined. */
  readonly join: (routes: readonly Facts[]) => Facts;
}
