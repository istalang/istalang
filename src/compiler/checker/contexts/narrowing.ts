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
import type { FunctionDeclaration } from '../../syntax/declarations/index.ts';
import type { Expression, MemberAccess, TupleElement } from '../../syntax/expressions/index.ts';
import type { Lambda } from '../../syntax/expressions/lambdas.ts';
import type { Loop } from '../../syntax/statements/index.ts';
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

/**
 * What a test proves of the value it tests: its type where the test holds, and where it fails; and
 * of its parts a pattern tested, each by its steps from the value, the type each holds where it
 * holds (`b is Box{v is Int}`: `.v` holds an `Int`).
 */
export interface Proof {
  readonly whenTrue: Type;
  readonly whenFalse: Type;
  readonly parts?: readonly PartProof[] | undefined;
}

/** A part of a tested value, by its steps from it, and the type it holds where the test holds. */
export interface PartProof {
  readonly steps: readonly PathStep[];
  readonly type: Type;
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
  readonly readAs: (
    read: Identifier | MemberAccess,
    variable: VariableEntity,
    declared: Type,
  ) => Type;
  /**
   * The type `read`, a stored field's or a tuple item's read of a value narrowing may know of,
   * `declared` as its target reads, reads as where checking stands: what the facts know of it,
   * the read recorded as narrowed, else `declared`.
   */
  readonly readPartAs: (read: MemberAccess | TupleElement, declared: Type) => Type;
  /**
   * `facts`, knowing that `subject`, where narrowing can know of its value, holds `type`, and each
   * of its `parts` the type it gives.
   */
  readonly holding: (
    facts: Facts,
    subject: Expression,
    type: Type,
    parts?: readonly PartProof[],
  ) => Facts;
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
  /** What follows, where checking stands, runs where `facts` hold. */
  readonly advance: (facts: Facts) => void;
  /** Runs `work` where `facts` hold, as `within` does, and gives what holds where it ends. */
  readonly flow: <Result>(facts: Facts, work: () => Result) => Flowed<Result>;
  /** Notes that a `break` leaves `loop` where `facts` hold. */
  readonly exitTo: (loop: Loop, facts: Facts) => void;
  /** Checks `loop`'s body by `check`, and gives the facts at each `break` leaving it. */
  readonly exitsOf: (loop: Loop, check: () => void) => readonly Facts[];
  /**
   * The facts at a loop's start where they hold before it: none of a `let` that `loop` changes, as
   * its later turns see it.
   */
  readonly loopStart: (loop: Loop, facts: Facts) => Facts;
  /**
   * The facts a nested function `node` written here sees: the current ones, but of a captured `let`
   * changed after it, or in a loop around it, which may change before it runs.
   */
  readonly capturedBy: (node: Lambda | FunctionDeclaration) => Facts;
  /** The type the variable `read` names was declared with, where narrowing narrowed the read. */
  readonly narrowedFrom: (read: Expression) => Type | undefined;
  /** Whether narrowing can know of the value `read`, checked already, reads: a stable path. */
  readonly isStable: (read: Expression) => boolean;
  /** Whether the facts where checking stand know something of the value `read` reads. */
  readonly knows: (read: Expression) => boolean;
  /**
   * Notes that the value `target` names, a place of type `declared`, now holds a value of `type`
   * assigned to it, met with `declared`.
   */
  readonly assigned: (target: Expression, type: Type, declared: Type) => void;
  /** Forgets what is known of the value `target` names, which may now hold any of its type's. */
  readonly forget: (target: Expression) => void;
  /**
   * Notes that `read`, a narrowed variable, is passed whole, as declared, to a callee that may change
   * it: it reads as declared, and nothing is known of it from here on.
   */
  readonly passWhole: (read: Expression) => void;
  /**
   * Notes that `place` is passed by `&`, as a receiver or an argument, to a callee that may change
   * its parts, though not what it is: nothing is known of them from here on.
   */
  readonly changedWithin: (place: Expression) => void;
}

/** What a piece of work gave, and the facts where it ended. */
export interface Flowed<Result> {
  readonly result: Result;
  readonly end: Facts;
}
