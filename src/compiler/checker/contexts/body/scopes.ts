/**
 * A body's constraint scopes, as the constructs checked in them see them
 * (docs/work/done/variance-inference/i2-scope.md): the members that join one, and what a construct asks
 * of the current one. The scopes themselves, and the protocol placing each expression in them, are
 * wiring/body/ (constraint-scope/index.ts, body-scopes.ts, scope-protocol.ts).
 *
 * This is the body's contract, so it names inference, whose system of variables a scope is; only
 * what checks a body imports it, never the type model (.dependency-cruiser.mjs).
 */

import type { Expression } from '../../../syntax/expressions/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { Admits } from '../../types/fitting/expected/member-taken.ts';
import type { Inference } from '../../types/inference/infer.ts';
import type { Settling } from '../../types/inference/settling/settle.ts';
import type { Type } from '../../types/type/index.ts';

/** A generic call or literal joined to a scope, its inference open until the scope settles. */
export interface ScopeMember {
  /**
   * The node the member is, whose type completing it records; none for a member whose own handler
   * records it, as a call an operator makes.
   */
  readonly node: Expression | undefined;
  /** Its inference, in the scope's system. */
  readonly inference: Inference;
  /** How its type parameters settle where it stands. */
  readonly settling: Settling;
  /** Its value's type, in the scope's variables. */
  readonly type: Type;
  /** Completes it once the scope is solved, recording what it makes; its type then. */
  readonly complete: () => Type;
}

/**
 * An expression the scope checks once it knows what is expected of it (i2-scope.md §3), its type
 * until then its placeholder, a variable of the scope.
 */
export interface PostponedMember {
  readonly node: Expression;
  /** Its placeholder's inference, in the scope's system. */
  readonly inference: Inference;
  /** Its placeholder, as a type. */
  readonly type: Type;
  /** Whether it can be a value of a type, a part open in the scope being anything. */
  readonly admits: Admits;
  /**
   * Whether it has a type of its own where nothing is expected of it, as a `struct{…}`'s shape, so
   * only siblings of a type of their own beside it decide it (§8.1 rule 3), never other literals.
   */
  readonly standsAlone?: boolean | undefined;
  /**
   * Its shape, where judging it builds what is expected of it from parts checked already, as a
   * `struct{…}`'s fields: judging relates them to what it builds, so it bounds what they reach.
   */
  readonly shape?: Type | undefined;
  /** Checks it where `expected` is what is known of what is expected of it: its type then. */
  readonly judge: (expected: Type | undefined) => Type;
}

/**
 * The scope current where it was taken, to check in again (`Scopes.here`): runs `check` with it
 * current, or with none where none was.
 */
export type InScope = <Result>(check: () => Result) => Result;

/** A body's constraint scopes, as its checking works through them. */
export interface Scopes {
  /** Whether a scope is current. */
  readonly isOpen: boolean;
  /**
   * The scope current now, to check in again later, as a `return` deep in a lambda's statements
   * checks its value in the scope the lambda's result lives in.
   */
  readonly here: () => InScope;
  /** Whether `type` mentions a variable of the current scope, open until it settles. */
  readonly holds: (type: Type | undefined) => boolean;
  /**
   * Whether `type` mentions a placeholder the current scope has yet to judge (`postpone`), so
   * checking it is still to come, as a bare variant's call's arguments are.
   */
  readonly awaitsJudging: (type: Type) => boolean;
  /**
   * Runs `then` with what the current scope judges the placeholder `type` is, once it does, as the
   * scope it was taken in is current; whether `type` is a placeholder still to be judged.
   */
  readonly whenJudged: (type: Type, then: (judged: Type) => void) => boolean;
  /**
   * The inference holding the current scope's system, which a generic literal infers in and a
   * call's candidates start from (`Inference.commitTo`); undefined while none is open, or none of
   * its members has joined.
   */
  readonly root: Inference | undefined;
  /**
   * Moves `inference` into the current scope's system, which becomes its own where no member has
   * joined yet, as a literal's does before its items are checked; with none open, does nothing.
   */
  readonly commit: (inference: Inference) => void;
  /**
   * Joins `member` to the current scope, its inference committed to it: its type, open until the
   * scope settles; with none open, settles it at once: its type, settled.
   */
  readonly join: (member: ScopeMember) => Type;
  /**
   * Joins `member` to the current scope, which checks it once it knows what is expected of it: its
   * placeholder, open until then. Only while a scope is open.
   */
  readonly postpone: (member: PostponedMember) => Type;
  /**
   * `type`, open in the current scope, with what is settled in place and, for the rest, what the
   * expected type chooses where settling would take it (settle.ts rule 2): what a lambda's body is
   * guided by.
   */
  readonly guided: (type: Type) => Type;
  /**
   * `types`, what a call no candidate takes is given, with what they hold settled for it to choose
   * again (§7.1, §8.1): each variable by its own policy, a local's by its uses so far, as a choice
   * made now (`settledNow`), a scope's only where a default alone decides it, as it will settle
   * (`pickArr(empty())` for `fn empty<T = Int>() -> Array<T>` chooses as `Array<Int>`); undefined
   * where they hold nothing so settled.
   */
  readonly settledToChoose: (
    types: readonly (Type | undefined)[],
    site: NodeOf<string>,
  ) => readonly (Type | undefined)[] | undefined;
  /**
   * `type`, read by a choice made now (proposal 21, Rule 2: a member of a value of it, the overload
   * an argument of it chooses, a decided comparison), with what it holds settled first in the
   * system owning it, each variable by its own policy: a local's by its uses so far, a scope's as
   * its call settles it, the placeholders giving it judged first; one nothing decides yet is
   * reported, read as the error type (wiring/body/scopes/settle-now.ts).
   */
  readonly settledNow: (type: Type, site: NodeOf<string>) => Type;
  /**
   * `type`, a value's read to choose by it now (a member, a callee, a pattern, `??`), settled
   * first (`settledNow`) where what it holds open can't answer what is read of it: where it is
   * itself a variable, as `xs[0]` of an open `xs` is, or holds a computed type the scope still
   * holds, or `answers`, the reader's own question, says the open type can't (`bag().put([])`'s
   * `Bag<T>` finds `put`; `same(xs, ys)`'s bare `T` finds nothing). A type holding a variable
   * further in, as `xs` itself, stays open otherwise.
   */
  readonly choosing: (type: Type, site: NodeOf<string>, answers?: (open: Type) => boolean) => Type;
  /**
   * `type`, a receiver read to look a member up on it (§6.2), chosen by (`choosing`) only as far as
   * its head: where it is itself a variable the scope holds, it is fixed to what it solves to with
   * what it waits on left open, so `id(Bag{label: "x"}).put([1])` finds `put` on a `Bag<T>` whose
   * `T` its call infers, as `put(id(Bag{label: "x"}), [1])` does.
   */
  readonly headed: (type: Type, site: NodeOf<string>) => Type;
  /**
   * Gives the error type where each of `types` still open in the current scope goes, those of
   * arguments a call that can't be made took, so variables only that call would have bounded
   * settle to it, reporting nothing more.
   */
  readonly abandon: (types: readonly (Type | undefined)[]) => void;
  /**
   * Runs `check` in a scope of its own, which settles once it is done, as a call continuing an
   * optional chain is checked: the type it gives, settled.
   */
  readonly isolated: (check: () => Type) => Type;
  /** Reuses the current constraint scope or opens one to settle this value. */
  readonly inOpenScope: (check: () => Type) => Type;
  /**
   * Runs `work` once the current scope is solved, with the scope's types as solved, before its
   * members complete, as a call no candidate takes reports then; with none open, at once.
   */
  readonly whenSolved: (work: (solved: (type: Type) => Type) => void) => void;
  /**
   * Writes a record of `type` again, as `write` does, with it solved once the current scope is,
   * where the scope holds it: a lambda's function, recorded as its body gave it.
   */
  readonly recorded: (type: Type, write: (solved: Type) => void) => void;
  /** Whether an open scope, the current one or one around it, holds `type` (`holds`). */
  readonly heldOpen: (type: Type) => boolean;
  /**
   * Runs `work` once the open scopes holding any of `types` are solved, the current one or one
   * around it, as a lambda's body checked after its scope's turn reads what that scope still
   * infers; whether any holds one, `work` never running otherwise.
   */
  readonly whenHeldSolved: (
    types: readonly Type[],
    work: (solved: (type: Type) => Type) => void,
  ) => boolean;
}
