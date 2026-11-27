/**
 * Narrowing's contract (proposal 19, docs/work/narrowing/design.md): what the tests known to hold
 * where checking stands prove of the values they test, as the constructs checking a body read and
 * extend it. The operations and the state are constructs/narrowing/; the body wires them.
 *
 * - Facts flow forward as checking goes, as an immutable value: a construct computes its parts'
 *   facts from its own and its tests' outcomes, and leaving it returns to the facts before it. A
 *   check postponed captures them with the rest of its place (`here`).
 * - A value is a path from a variable: its stored fields by name and tuple items by position, never
 *   by where they lie, which an instantiation may change. A field `"0"` and position 0 differ.
 * - Of a value of an enum, what is known is also which of its variants it may hold (`Known`): a
 *   variant is no type (§5.3), so this rides beside the type, which stays the enum.
 * - Facts are never kept past the check; a read records only what it read: its type, and the
 *   variants it may hold.
 */

import type { VariableEntity } from '../../binder/entities/variables.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type { MemberAccess } from '../../syntax/expressions/access/index.ts';
import type { Lambda } from '../../syntax/expressions/closures/lambdas.ts';
import type { Expression } from '../../syntax/expressions/index.ts';
import type { TupleElement } from '../../syntax/expressions/literals/tuples.ts';
import type { Loop } from '../../syntax/statements/loops.ts';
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
interface Proof {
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

/**
 * How the facts of the body being checked flow: where checking stands, through the routes its
 * constructs compose, and through the conditions and tests deciding them.
 */
export interface NarrowingRoutes {
  /** The facts where checking stands. */
  readonly current: Facts;
  /** Runs `work` where `facts` hold, then returns to the facts before it. */
  readonly within: <Result>(facts: Facts, work: () => Result) => Result;
  /** Runs `work` where `facts` hold, as `within` does, and gives what holds where it ends. */
  readonly flow: <Result>(facts: Facts, work: () => Result) => Flowed<Result>;
  /** What follows, where checking stands, runs where `facts` hold. */
  readonly advance: (facts: Facts) => void;
  /** What holds wherever any of `routes` leads: the routes that run, joined. */
  readonly join: (routes: readonly Facts[]) => Facts;
  /** Notes that a `break` leaves `loop`, or a `continue` ends its turn, where `facts` hold. */
  readonly exitTo: (loop: Loop, exit: 'break' | 'continue', facts: Facts) => void;
  /**
   * Checks `loop` by `check` from its head, where what holds before it joins what its turns bring
   * back (constructs/narrowing/loop-turns.ts), and gives the routes leaving it: `check`'s, and its
   * `break`s'.
   */
  readonly throughLoop: (loop: Loop, check: () => LoopRoutes) => readonly Facts[];
  /**
   * The facts a nested function `node` written here sees: the current ones, but of a captured `let`
   * changed after it, or in a loop around it, which may change before it runs.
   */
  readonly capturedBy: (node: Lambda | FunctionDeclaration) => Facts;
  /**
   * `facts`, knowing what `evidence` proves of `subject`, where narrowing can know of its value,
   * and of the names it binds.
   */
  readonly holding: (facts: Facts, subject: Expression, evidence: Evidence) => Facts;
  /**
   * Notes what `test`, just checked, proves (`noted.proven`) and, where its operands' types fix
   * its value, that its other outcome never runs (`noted.decided`), and gives the outcomes noted,
   * by which it and a condition composing it are decided (`decidedBy`).
   */
  readonly recordTest: (test: Expression, noted: NotedTest) => Outcomes;
  /**
   * Checks `condition` by `check` where the current facts hold, and gives its outcomes: what its
   * tests, or the `not`, `and` and `or` composing them, noted; the current facts both ways where
   * it noted none.
   */
  readonly outcomes: (condition: Expression, check: () => void) => Outcomes;
  /** Notes `outcomes` as `condition`'s, just checked, which composes its parts' own. */
  readonly recordOutcomes: (condition: Expression, outcomes: Outcomes) => void;
}

/**
 * The routes one check of a loop gives, but its `break`s and `continue`s: those leaving it, and
 * those ending a turn, which go back to its head.
 */
export interface LoopRoutes {
  readonly leaving: readonly Facts[];
  readonly turning: readonly Facts[];
}

/** What a change to a value narrowing knows of teaches, or makes it forget. */
export interface NarrowingChanges {
  /**
   * Notes that the value `target` names, a place of type `declared`, now holds `value`: of the
   * members of `declared` a value of its type may be, and of the variants of an enum it holds.
   */
  readonly assigned: (target: Expression, value: Known, declared: Type) => void;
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

/** What the reads checked already recorded of what narrowing knew where they stand. */
export interface NarrowingQueries {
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
  /** The type the variable `read` names was declared with, where narrowing narrowed the read. */
  readonly narrowedFrom: (read: Expression) => Type | undefined;
  /**
   * The variants the value `read`, checked already, read as of an enum may hold, where its tests
   * ruled some out; undefined where it may hold any.
   */
  readonly variantsOf: (read: Expression) => Variants | undefined;
  /** Whether narrowing can know of the value `read`, checked already, reads: a stable path. */
  readonly isStable: (read: Expression) => boolean;
  /** Whether the facts where checking stand know something of the value `read` reads. */
  readonly knows: (read: Expression) => boolean;
}

/**
 * The facts of the body being checked, as its constructs read and extend them. Constructs reach
 * every role through their context; the roles name what each operation is for.
 */
export type Narrowing = NarrowingRoutes & NarrowingChanges & NarrowingQueries;

/** What a piece of work gave, and the facts where it ended. */
export interface Flowed<Result> {
  readonly result: Result;
  readonly end: Facts;
}
