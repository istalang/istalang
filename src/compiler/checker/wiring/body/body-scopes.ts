/**
 * A body's constraint scopes (docs/work/done/variance-inference/i2-scope.md, constraint-scope.ts): which
 * one is current, and in which one each expression is checked, as the scope protocol places it
 * (scope-protocol.ts). BodyChecker checks and records; this decides the scope that happens in.
 *
 * - An expression that opens a scope where none is current settles it once it is checked, on every
 *   path, a throw included. One checked with no scope current (a boundary, a literal decided by
 *   where it goes, a part read settled) has its parts each settle on their own.
 * - What an expression checked outside a scope expects never names a variable, which only the scope
 *   holding it knows (`closed`), but for a literal decided by where it goes, which reads it as
 *   given.
 * - A member that joins with no scope open settles at once, in a scope of its own, which its
 *   inference's system is, so what it judges still joins it.
 * - What settling does for a member (completing it and recording its type, judging a placeholder,
 *   work waiting for the scope) runs where it joined, not where the scope settles: in the functions
 *   being checked then, since a lambda checked while a scope is open joins it from inside, and in
 *   the words of the sugar it was built for, if any (checker/desugaring/).
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../syntax/expressions/readings.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { InScope, PostponedMember, ScopeMember, Scopes } from '../../contexts/scopes.ts';
import type { Inference } from '../../types/inference/infer.ts';
import { mentionsAnyVariable } from '../../types/inference/variables.ts';
import type { Substitution } from '../../types/parts/substitution.ts';
import type { OpenKey, Type } from '../../types/type/index.ts';
import { ConstraintScope, type ScopeSettling } from './constraint-scope.ts';
import type { OpenLocals } from './open-locals.ts';
import { placeOf, standingOf } from './scope-protocol.ts';

/**
 * Runs work where it was made: in the functions being checked then, reporting in the words of the
 * sugar a node then being checked was built for (checker/desugaring/).
 */
type Here = <Result>(work: () => Result) => Result;

/** How a body's scopes reach the rest of its checker. */
interface ScopeSeams {
  /** The body's open locals, made once a declaration leaves one open (open-locals.ts). */
  readonly locals: () => OpenLocals;
  /** Records a node's type, as settling a scope records each member's. */
  readonly record: (node: Expression, type: Type) => void;
  /** The protocol's (scope-protocol.ts `ScopeHolding`). */
  readonly decidesItems: (expected: Type) => boolean;
  /** Runs work later where it is made now. */
  readonly here: () => Here;
}

/** A value of `found` fitted where `expected` is, at `site`. */
interface FitAt {
  readonly found: Type;
  readonly expected: Type;
  readonly site: NodeOf<string>;
}

export class BodyScopes implements Scopes {
  readonly #settling: ScopeSettling;
  readonly #seams: ScopeSeams;
  #current: ConstraintScope | undefined;
  /** The body's open locals (open-locals.ts), once a declaration leaves one open. */
  #locals: OpenLocals | undefined;
  /** The initializer of the local being declared with no annotation, if any (`declaringLocal`). */
  #declaring: Expression | undefined;
  /** The scopes still open but made not current around the current one, innermost last. */
  readonly #around: ConstraintScope[] = [];

  readonly decidesItems: (expected: Type) => boolean;

  constructor(seams: ScopeSeams) {
    this.#settling = { suspended: (check) => this.suspended(check) };
    this.#seams = seams;
    this.decidesItems = seams.decidesItems;
  }

  get isOpen(): boolean {
    return this.#current !== undefined;
  }

  here(): InScope {
    const scope = this.#current;
    return (check) => this.#within(scope, check);
  }

  holds(type: Type | undefined): boolean {
    return type !== undefined && this.#current?.holds(type) === true;
  }

  /** The inference holding the current scope's system; undefined while none is open. */
  get root(): Inference | undefined {
    return this.#current?.root;
  }

  /**
   * Checks `node` by `check` where the protocol places it, with what it may read of `given`; one
   * the scope may postpone (`postponable`) in the current scope, if any.
   */
  checking(
    node: Expression,
    given: Type | undefined,
    check: (expected: Type | undefined) => Type,
    postponable: boolean,
  ): Type {
    // `default` is 'opens'.
    switch (placeOf(this, node, given, postponable)) {
      case 'boundary':
        return this.suspended(() => check(closed(given)));
      case 'decided':
        return this.suspended(() => check(given));
      case 'joins':
        return this.#current === undefined ? check(closed(given)) : check(given);
      default:
        if (this.#current !== undefined) {
          return check(given);
        }
        return node === this.#declaring
          ? this.#openingLocal(() => check(closed(given)))
          : this.#opening(this.#newScope(), () => this.#advised(check, closed(given)));
    }
  }

  /**
   * Checks `initializer`, a local's declared with no annotation, by `check`, leaving open what
   * nothing decides of its type for the local's uses to (Rule 3, open-locals.ts): its type.
   */
  declaringLocal(initializer: Expression, check: () => Type): Type {
    const outer = this.#declaring;
    this.#declaring = unparenthesized(initializer);
    try {
      return check();
    } finally {
      this.#declaring = outer;
    }
  }

  /**
   * Holds `inference`'s variables open for the uses of the local `node`, an empty literal, is the
   * initializer of; false where it is none, and `inference` stays the literal's own.
   */
  openLocal(node: Expression, inference: Inference, variables: readonly OpenKey[]): boolean {
    if (node !== this.#declaring) {
      return false;
    }
    this.#openLocals().open(inference, variables);
    return true;
  }

  writtenInto(found: Type, place: Type, site: NodeOf<string>): void {
    if (this.holdsOpen(found) || this.holdsOpen(place)) {
      this.#openLocals().bound(found, place, site);
    }
  }

  /**
   * `type`, a value's read to choose by it now (`BodyContext.settled`): settled first where it is
   * itself what a local's uses still decide, as `xs[0]` of an open `xs`; a type holding one
   * further in, as `xs` itself, stays open for its uses.
   */
  choosing(type: Type, site: NodeOf<string>): Type {
    return type.kind === 'variable' ? this.settledNow(type, site) : type;
  }

  settledNow(type: Type, site: NodeOf<string>): Type {
    return this.#locals?.holds(type) === true ? this.#locals.settleNow(type, site) : type;
  }

  /** Whether `type` holds a variable of the body's open locals. */
  holdsOpen(type: Type): boolean {
    return this.#locals?.holds(type) === true;
  }

  /**
   * Whether a value of `found` is fitted where `expected` is only once what either holds open has
   * settled, by `refit` then, with types as they settled: what the current scope still infers, as it
   * settles; and what a local's uses decide (Rule 3), which a place it is read into bounds.
   */
  fitsLater({ found, expected, site }: FitAt, refit: (found: Type, into: Type) => void): boolean {
    const later = (solved: (type: Type) => Type) => refit(solved(found), solved(expected));
    if (this.holds(found) || this.holds(expected)) {
      if (!this.holds(expected)) {
        // What it goes into advises it now, as a call's expected type does its result.
        this.root?.expect(found, expected);
      }
      this.whenSolved(later);
      return true;
    }
    if (this.holdsOpen(found) || this.holdsOpen(expected)) {
      this.#openLocals().bound(found, expected, site);
      this.#whenLocalsSettle(later);
      return true;
    }
    return false;
  }

  settledFor<Result>(
    types: readonly Type[],
    work: (solved: (type: Type) => Type) => Result,
  ): Result | undefined {
    if (!types.some((type) => this.holdsOpen(type))) {
      return work((type) => type);
    }
    this.#whenLocalsSettle(work);
    return undefined;
  }

  /** Runs `work` once what the locals' uses decide has settled, with types as they settled. */
  #whenLocalsSettle(work: (solved: (type: Type) => Type) => void): void {
    const here = this.#seams.here();
    this.#openLocals().whenSettled((solved) => here(() => work(solved)));
  }

  exactly(type: Type, as: Type): Type {
    return this.#locals !== undefined && (this.#locals.holds(type) || this.#locals.holds(as))
      ? this.#locals.exactly(type, as)
      : type;
  }

  /** Notes that `type`, which may hold open locals, flows out of the body (Rule 3). */
  escapes(type: Type): void {
    this.#locals?.escapes(type);
  }

  /** Settles the body's open locals, reporting through `reporting`: what each settled to. */
  settleLocals(): Substitution {
    return this.#locals?.settle() ?? new Map();
  }

  /** The body's open locals, held from the first a declaration leaves open. */
  #openLocals(): OpenLocals {
    this.#locals ??= this.#seams.locals();
    return this.#locals;
  }

  /** A scope of its own, its system starting as a copy of the open locals', if any. */
  #newScope(): ConstraintScope {
    return new ConstraintScope(this.#locals);
  }

  /**
   * Checks a local's initializer in a scope of its own by `check`, settling it once done, on every
   * path; what nothing bounds in its type is left open for the local's uses.
   */
  #openingLocal(check: () => Type): Type {
    const scope = this.#newScope();
    let type: Type | undefined;
    const checked = () => {
      type = check();
      return type;
    };
    return this.#inside(scope, checked, () =>
      scope.settle(
        this.#settling,
        type === undefined ? undefined : { type, locals: () => this.#openLocals() },
      ),
    );
  }

  /**
   * Runs `handle`, `node`'s handler where `expected` is what it is checked against: with no scope
   * current for a literal decided by where it goes, so its items settle on their own; else as it
   * stands. A postponed member is judged through here too, placed where it joined.
   */
  handling(node: Expression, expected: Type | undefined, handle: () => Type): Type {
    return standingOf(this, node, expected) === 'decided' ? this.suspended(handle) : handle();
  }

  /** Runs `check` with no scope current: what it gives. */
  suspended<Result>(check: () => Result): Result {
    return this.#within(undefined, check);
  }

  /** Runs `check` in a scope of its own, which settles once it is done: its type, settled. */
  isolated(check: () => Type): Type {
    const scope = this.#newScope();
    const type = this.#opening(scope, check);
    return scope.solved(type);
  }

  commit(inference: Inference): void {
    this.#current?.commit(inference);
  }

  /** Joins `member` to the current scope: its type, open; with none open, settles it: its type. */
  join(member: ScopeMember): Type {
    const bound = this.#bound(member);
    if (this.#current !== undefined) {
      return this.#current.join(bound);
    }
    let completed = member.type;
    const complete = () => {
      completed = bound.complete();
      return completed;
    };
    this.#opening(this.#newScope(), () => this.#current?.join({ ...bound, complete }));
    return completed;
  }

  postpone(member: PostponedMember): Type {
    const scope = this.#current ?? unreachable('A placeholder joins only an open scope.');
    const here = this.#seams.here();
    scope.postpone({ ...member, judge: (expected) => here(() => member.judge(expected)) });
    return member.type;
  }

  guided(type: Type): Type {
    return this.#current?.guided(type) ?? type;
  }

  fixDefaults(types: readonly (Type | undefined)[]): boolean {
    const open = types.filter((type): type is Type => this.holds(type));
    return this.#current?.fixDefaults(open) === true;
  }

  /** Gives the error type where each of `types` still open in the current scope goes. */
  abandon(types: readonly (Type | undefined)[]): void {
    const scope = this.#current;
    for (const type of types) {
      if (type !== undefined && scope?.holds(type) === true) {
        scope.root?.abandon(type);
      }
    }
  }

  whenSolved(work: (solved: (type: Type) => Type) => void): void {
    if (this.#current === undefined) {
      work((type) => type);
    } else {
      const here = this.#seams.here();
      this.#current.whenSolved((solved) => here(() => work(solved)));
    }
  }

  /**
   * Notes a record written as `type`, which `write` writes again with it solved once the innermost
   * open scope holding it settles: the current one, or one around it, as a lambda's body checked
   * with none current records what its parameters hold of the scope it was judged in.
   */
  recorded(type: Type, write: (solved: Type) => void): void {
    const holding = [this.#current, ...this.#around.toReversed()].find(
      (scope) => scope?.holds(type) === true,
    );
    if (holding !== undefined) {
      const here = this.#seams.here();
      holding.whenSolved((solved) => here(() => write(solved(type))));
    }
  }

  /**
   * `member`, completed where it joined, recording its node's type there: completing it records
   * what it makes as the functions around it handle it.
   */
  #bound(member: ScopeMember): ScopeMember {
    const here = this.#seams.here();
    const { node } = member;
    const complete = () =>
      here(() => {
        const type = member.complete();
        if (node !== undefined) {
          this.#seams.record(node, type);
        }
        return type;
      });
    return { ...member, node: undefined, complete };
  }

  /** Runs `check` with `scope` current, the outer one current again after. */
  #within<Result>(scope: ConstraintScope | undefined, check: () => Result): Result {
    return this.#inside(scope, check, () => undefined);
  }

  /** Runs `check` in `scope`, settling it once done, on every path; the outer one current again. */
  /**
   * `check`'s type where `expected` is what it is checked against, the scope it opened told so
   * before it settles, which only advises (types/inference/bounds.ts), as a call's expected type
   * does its result: a literal it holds open settles as what it goes into keeps it (§4.3).
   */
  #advised(check: (expected: Type | undefined) => Type, expected: Type | undefined): Type {
    const type = check(expected);
    if (expected !== undefined && this.holds(type)) {
      this.root?.expect(type, expected);
    }
    return type;
  }

  #opening<Result>(scope: ConstraintScope, check: () => Result): Result {
    return this.#inside(scope, check, () => scope.settle(this.#settling));
  }

  /**
   * Runs `check` with `scope` current, the outer one around it, then `after` on every path; the
   * outer one current again.
   */
  #inside<Result>(
    scope: ConstraintScope | undefined,
    check: () => Result,
    after: () => void,
  ): Result {
    const outer = this.#current;
    if (outer !== undefined) {
      this.#around.push(outer);
    }
    this.#current = scope;
    try {
      return check();
    } finally {
      try {
        after();
      } finally {
        this.#current = outer;
        if (outer !== undefined) {
          this.#around.pop();
        }
      }
    }
  }
}

/**
 * `expected` as an expression checked outside a scope reads it: none where it mentions a call's
 * variable, which only the scope holding it knows.
 */
export function closed(expected: Type | undefined): Type | undefined {
  return expected !== undefined && mentionsAnyVariable(expected) ? undefined : expected;
}
