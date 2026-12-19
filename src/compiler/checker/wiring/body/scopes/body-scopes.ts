/**
 * A body's constraint scopes (docs/work/done/variance-inference/i2-scope.md,
 * constraint-scope/index.ts): which one is current, and in which one each expression is checked, as
 * the scope protocol places it (scope-protocol.ts). BodyChecker checks and records; this decides
 * the scope that happens in.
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
 *   the words of the sugar it was built for, if any (checker/constructs/desugaring/).
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type {
  InScope,
  PostponedMember,
  ScopeMember,
  Scopes,
} from '../../../contexts/body/scopes.ts';
import type { Inference } from '../../../types/inference/infer.ts';
import { fixedIn } from '../../../types/inference/system-reading.ts';
import { mentionsAnyVariable } from '../../../types/inference/variables.ts';
import { computedTypesIn } from '../../../types/parts/type-parts.ts';
import type { OpenKey, Type } from '../../../types/type/index.ts';
import type { BodyLocals } from './body-locals.ts';
import { ConstraintScope, type ScopeSettling } from './constraint-scope/index.ts';
import type { Here } from './here.ts';
import { placeOf, standingOf } from './scope-protocol.ts';
import type { Lender, SettlingNow } from './settle-now.ts';
import type { VariableReporting } from './undecided.ts';

/** How a body's scopes reach the rest of its checker. */
interface ScopeSeams {
  /** The body's locals whose uses still decide their types (body-locals.ts). */
  readonly locals: BodyLocals;
  /** Records a node's type, as settling a scope records each member's. */
  readonly record: (node: Expression, type: Type) => void;
  /** The protocol's (scope-protocol.ts `ScopeHolding`). */
  readonly decidesItems: (expected: Type) => boolean;
  /** Runs work later where it is made now. */
  readonly here: () => Here;
  /** How the body reports a variable nothing decides (undecided.ts). */
  readonly reporting: VariableReporting;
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
  /** The scopes still open but made not current around the current one, innermost last. */
  readonly #around: ConstraintScope[] = [];
  /** How many trial solves of choices made now are running (`#probing`), which commit nothing. */
  #probes = 0;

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
    return (check) => {
      scope?.includeLocals(this.#lender());
      return this.#current === scope ? check() : this.#within(scope, check);
    };
  }

  holds(type: Type | undefined): boolean {
    return type !== undefined && this.#current?.holds(type) === true;
  }

  awaitsJudging(type: Type): boolean {
    return this.#current?.awaitsJudging(type) === true;
  }

  whenJudged(type: Type, then: (judged: Type) => void): boolean {
    const here = this.#seams.here();
    return this.#current?.whenJudged(type, (judged) => here(() => then(judged))) === true;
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
        return this.#seams.locals.isDeclaring(node)
          ? this.#openingLocal(() => check(closed(given)))
          : this.#opening(this.#newScope(), () => this.#advised(check, closed(given)));
    }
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
    const { locals } = this.#seams;
    if (locals.writtenInto(found, expected, site)) {
      locals.whenSettled(later);
      return true;
    }
    return false;
  }

  /** A scope of its own, borrowing from what owns the body's open variables (`#lender`). */
  #newScope(): ConstraintScope {
    return new ConstraintScope(
      this.#lender(),
      () => this.#seams.locals.held,
      this.#seams.reporting,
    );
  }

  /**
   * The open scope whose system owns every variable open in the body now, the open locals' and
   * every outer scope's: the innermost one with a system, which borrowed from the one before it
   * (constraint-scope/index.ts); undefined where none has one, the open locals then owning theirs.
   */
  #live(): ConstraintScope | undefined {
    return this.#openScopes().find((scope) => scope.lending !== undefined);
  }

  /** The system of the live scope (`#live`), which the body's open locals act on while it is open. */
  get live(): Inference | undefined {
    return this.#live()?.lending;
  }

  /** What a scope opened now borrows from: the live scope, else the open locals, if any. */
  #lender(): Lender | undefined {
    const locals = this.#seams.locals.held;
    return this.#live()?.asLender ?? locals?.asLender;
  }

  /** The scopes open, the current one first, then those around it, innermost first. */
  #openScopes(): readonly ConstraintScope[] {
    const current = this.#current === undefined ? [] : [this.#current];
    return [...current, ...this.#around.toReversed()];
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
        type === undefined ? undefined : { type, locals: () => this.#seams.locals.opened() },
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

  /** An operation needing open inference can share a scope its caller already opened. */
  inOpenScope(check: () => Type): Type {
    return this.isOpen ? check() : this.isolated(check);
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

  settledNow(type: Type, site: NodeOf<string>): Type {
    return this.#settledNow(type, site);
  }

  settledToChoose(
    types: readonly (Type | undefined)[],
    site: NodeOf<string>,
  ): readonly (Type | undefined)[] | undefined {
    const locals = this.#seams.locals.held;
    const holdsLocals = (type: Type | undefined): type is Type =>
      type !== undefined && locals?.holds(type) === true;
    const local = (variable: OpenKey) => locals?.settlingOf(variable) !== undefined;
    const byUses = types.map((type) =>
      holdsLocals(type) ? this.#settledNow(type, site, { among: local }) : type,
    );
    const open = byUses.filter((type): type is Type => this.holds(type));
    const defaulted = this.#current?.fixDefaults(open) === true;
    if (!(defaulted || types.some(holdsLocals))) {
      return undefined;
    }
    const root = this.live;
    return root === undefined
      ? byUses
      : byUses.map((type) => (type === undefined ? type : fixedIn(type, root.reading)));
  }

  /**
   * `type`, read by a choice made now at `site`, settled in the system owning what it holds, those
   * of its variables `among` says if given, or only its heads (settle-now.ts).
   */
  #settledNow(
    type: Type,
    site: NodeOf<string>,
    { among, headsOnly }: Pick<SettlingNow, 'among' | 'headsOnly'> = {},
  ): Type {
    if (this.#probes > 0) {
      // A choice made now settles by solving a trial copy, a probe: what checking that asks of a
      // choice made in turn (a witness instantiated) reads the type as it stands, so nothing commits.
      return type;
    }
    const probing = (solve: () => void) => this.#probing(solve);
    const live = this.#live();
    if (live !== undefined) {
      return live.settledNow(type, site, { among, headsOnly, probing });
    }
    const locals = this.#seams.locals.held;
    return locals?.holds(type) === true ? locals.settleNow(type, site, probing) : type;
  }

  /** Runs `solve`, a choice made now's trial solve, as a probe (`#settledNow`). */
  #probing(solve: () => void): void {
    this.#probes += 1;
    try {
      solve();
    } finally {
      this.#probes -= 1;
    }
  }

  headed(type: Type, site: NodeOf<string>): Type {
    const head =
      type.kind === 'variable' && this.holds(type)
        ? this.#settledNow(type, site, { headsOnly: true })
        : type;
    return this.choosing(head, site);
  }

  choosing(type: Type, site: NodeOf<string>, answers?: (open: Type) => boolean): Type {
    const answered =
      type.kind !== 'variable' &&
      (!this.holds(type) || (computedTypesIn(type).length === 0 && (answers?.(type) ?? true)));
    return answered ? type : this.settledNow(type, site);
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
    const holding = this.#openScopes().find((scope) => scope.holds(type));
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
    return { ...member, complete };
  }

  /** Runs `check` with `scope` current, the outer one current again after. */
  #within<Result>(scope: ConstraintScope | undefined, check: () => Result): Result {
    return this.#inside(scope, check, () => undefined);
  }

  /**
   * `check`'s type where `expected` is what it is checked against, the scope it opened told so
   * before it settles, which only advises (types/inference/system/bounding/bounds/index.ts), as a
   * call's expected type does its result: a literal it holds open settles as what it goes into
   * keeps it (§4.3).
   */
  #advised(check: (expected: Type | undefined) => Type, expected: Type | undefined): Type {
    const type = check(expected);
    if (expected !== undefined && this.holds(type)) {
      this.root?.expect(type, expected);
    }
    return type;
  }

  /** Runs `check` in `scope`, settling it once done, on every path; the outer one current again. */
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
