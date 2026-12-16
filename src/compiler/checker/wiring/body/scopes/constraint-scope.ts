/**
 * A constraint scope (docs/work/done/variance-inference/i2-scope.md): the one system of variables the
 * generic calls and literals of an outermost expression infer in, the members that joined it, and
 * the records waiting for it to settle. The body's scopes hold the current one (body-scopes.ts);
 * what opened it settles it on every path, so no member is ever left unsettled.
 *
 * - A member's inference lives in the scope's system (`root`): a literal's from the start, a call's
 *   once its candidate is chosen and it joins (`Inference.commitTo`); the first member's system is
 *   the scope's, so a scope one call alone joins builds none. So what a member is given and gives bounds
 *   the very variables everything else in the scope sees, and no construct reads another's variables
 *   through its own parameters.
 * - An expression that needs what is expected of it to be checked (a lambda, a function or variant
 *   named as a value) is a placeholder member, a variable standing for its type (i2-scope.md §3).
 *   What it can't be a value of, it refuses as a bound, so a candidate a call probes that gives it
 *   one fails. The scope checks it once what is expected of it is known enough: its head; for a
 *   function its inputs, and for a computed type what decides its form (a mapped type's keys), none
 *   of which another placeholder still gives (a function its results, a struct literal held back
 *   what its fields reach, any other itself), settled then. Each ready one goes first; where none
 *   is, one waiting on no other, then the first to join. What it then is, its placeholder is taken
 *   as.
 * - A member whose result is computed from its variables (`N.Scope`, `S[K]`) has what decides it
 *   fixed as it joins, so what takes its value relates to the type it reduces to: inference never
 *   looks through a computed type, so only what the member is given bounds those variables, and
 *   related unreduced it would go into whichever member of a union it is tried against first. The
 *   placeholders giving them that are ready are judged first, as a lambda passed to it; one still
 *   waiting, or a variable nothing bounds yet, which only a default would settle, leaves it open.
 * - Settling judges every placeholder, those joining while that runs included, what waits on one
 *   (`whenJudged`) running as it is judged, before the next; then it solves every variable
 *   together, writes each record that waited, solved, and completes each member in the order they
 *   joined, what it was given before it. One pass writes every record.
 * - A scope opened while another is open borrows: its system starts as a copy of its lender's, the
 *   innermost open scope's (else the body's open locals', open-locals.ts), so a choice made in it
 *   reads every use so far. It solves only its own variables, holding every borrowed one open, a
 *   local's or its lender's, never fixing one, and hands back to its lender what it learned of
 *   them: each variable has one owner at a time. A local's initializer's scope leaves open what
 *   nothing bounds in its type, for the local's uses to decide (Rule 3).
 */

import { type Expression, unparenthesized } from '../../../../syntax/expressions/index.ts';
import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type { PostponedMember, ScopeMember } from '../../../contexts/body/scopes.ts';
import { expectedFunction } from '../../../types/fitting/expected.ts';
import { Inference } from '../../../types/inference/infer.ts';
import type { SettlingOf } from '../../../types/inference/settling/settle.ts';
import {
  expectationIn,
  fixedIn,
  unboundVariablesIn,
  waitsOn,
} from '../../../types/inference/system-reading.ts';
import { computedTypesIn, mentionsAnyOf, openKeysIn } from '../../../types/parts/type-parts.ts';
import { formDecidedBy } from '../../../types/type/computed-types.ts';
import type { OpenKey, Type } from '../../../types/type/index.ts';
import { membersOf } from '../../../types/type/index.ts';
import type { OpenLocals } from './open-locals.ts';
import { settledNow } from './settle-now.ts';
import type { VariableReporting } from './undecided.ts';
import { waitedOnBy } from './waited-on.ts';

/** What settling a scope does through the body context. */
export interface ScopeSettling {
  /** Runs `check` with no scope current, so whatever it checks settles on its own. */
  readonly suspended: (check: () => void) => void;
}

/**
 * A local's initializer's scope (Rule 3): its type, and the body's open locals, which take the
 * variables in it nothing bounds, left to the local's uses (open-locals.ts).
 */
export interface LocalOpening {
  readonly type: Type;
  readonly locals: () => OpenLocals;
}

export class ConstraintScope {
  /** The body's open locals, including those established by statements between result producers. */
  #locals: OpenLocals | undefined;
  /** The system the scope's started as a copy of, which it hands back to once solved. */
  #lender: Inference | undefined;
  #root: Inference | undefined;
  /** The variables the scope's system took on from another (`#borrow`), which it never settles. */
  readonly #borrowed = new Set<OpenKey>();
  readonly #members: ScopeMember[] = [];
  /** Each member that is a node, by it, to tell it where it goes (`destine`). */
  readonly #memberAt = new Map<Expression, ScopeMember>();
  readonly #postponed: PostponedMember[] = [];
  readonly #judged = new Set<PostponedMember>();
  /** What waits for a placeholder to be judged, with what it was judged to be (`whenJudged`). */
  readonly #onJudged = new Map<PostponedMember, ((judged: Type) => void)[]>();
  /** What waits for the scope to be solved: records written open, reports of calls not made. */
  readonly #waiting: ((solved: (type: Type) => Type) => void)[] = [];

  /** A scope borrowing from `lender`, if any (body-scopes.ts), beside the body's open `locals`. */
  constructor(lender: Inference | undefined, locals: OpenLocals | undefined) {
    this.#locals = locals;
    if (lender !== undefined) {
      this.#borrowFrom(lender);
    }
  }

  /** Incorporates local declarations and uses made while this scope was suspended for statements. */
  includeLocals(locals: OpenLocals | undefined): void {
    if (locals === undefined) {
      return;
    }
    this.#locals = locals;
    if (this.#root === undefined) {
      this.#borrowFrom(locals.owner());
    } else {
      this.#knowLocals();
    }
  }

  /**
   * Whether the scope's system holds every one of `held`, the body's open locals' variables, so it
   * owns them while open (open-locals.ts).
   */
  knowsAll(held: ReadonlySet<OpenKey>): boolean {
    const root = this.lending;
    return root !== undefined && [...held].every((variable) => root.reading.isVariable(variable));
  }

  /** Whether `type` mentions a variable the scope's system holds while it lends (`lending`). */
  knowsAny(type: Type): boolean {
    return this.lending?.mentionsVariables(type) === true;
  }

  /**
   * The scope's system, for a scope opened while this one is open to borrow from; undefined before
   * it has one, and once it is solved, having handed back to its own lender, as what completes it
   * reads it then.
   */
  get lending(): Inference | undefined {
    return this.#root?.isSolved === true ? undefined : this.#root;
  }

  /**
   * The inference holding the scope's system, which every member's lives in: the first member's,
   * so a scope only one call joins builds no system of its own; undefined before any joins. Where
   * the body holds open locals, a copy of their system, so its members see their variables.
   */
  get root(): Inference | undefined {
    return this.#root;
  }

  /**
   * Moves `inference` into the scope's system (`Inference.commitTo`), which is its own where the
   * scope has none yet.
   */
  commit(inference: Inference): void {
    if (this.#root === undefined) {
      this.#root = inference;
    } else {
      inference.commitTo(this.#root);
    }
  }

  /** Joins `member`, its inference committed to the scope: its type, as what takes it reads it. */
  join(member: ScopeMember): Type {
    this.commit(member.inference);
    this.#members.push(member);
    if (member.node !== undefined) {
      this.#memberAt.set(member.node, member);
    }
    return this.#reducedFirst(member.type);
  }

  /** Tells the member that is `node` the type it goes into (`Scopes.destine`). */
  destine(node: Expression, destination: Type): void {
    this.#memberAt.get(unparenthesized(node))?.destined?.(destination);
  }

  /** Joins `member`, a placeholder its inference infers, committed to the scope. */
  postpone(member: PostponedMember): void {
    this.commit(member.inference);
    this.#postponed.push(member);
  }

  /** `type` as what is settled and what the expected type chooses guide it (`Scopes.guided`). */
  guided(type: Type): Type {
    return this.#root === undefined ? type : this.#root.guidedIn(type, this.#settlingOf());
  }

  /** Fixes what only a default decides of `types` to it (`Scopes.fixDefaults`); whether any. */
  fixDefaults(types: readonly Type[]): boolean {
    return (
      this.#root?.fixDefaults(types, this.#settlingOf(), { standing: this.#standing() }) === true
    );
  }

  /** Runs `work` once the scope is solved, with its types as solved, before its members complete. */
  whenSolved(work: (solved: (type: Type) => Type) => void): void {
    this.#waiting.push(work);
  }

  /**
   * Whether `type` mentions a variable of this scope: its own or a local's, never one borrowed from
   * its lender scope, which settles it.
   */
  holds(type: Type): boolean {
    const root = this.#root;
    if (root === undefined || !root.mentionsVariables(type)) {
      return false;
    }
    const held = this.#locals?.held();
    return openKeysIn(type).some(
      (key) =>
        root.reading.isVariable(key) && (!this.#borrowed.has(key) || held?.has(key) === true),
    );
  }

  /** Whether `type` mentions a placeholder not judged yet (`Scopes.awaitsJudging`). */
  awaitsJudging(type: Type): boolean {
    const mentioned = new Set(openKeysIn(type));
    return this.#unjudged().some((member) => mentionsAnyOf(member.type, mentioned));
  }

  /** Runs `then` once the placeholder `type` is judged (`Scopes.whenJudged`); whether it waits. */
  whenJudged(type: Type, then: (judged: Type) => void): boolean {
    const member = this.#unjudged().find(
      ({ type: own }) =>
        own.kind === 'variable' && type.kind === 'variable' && own.variable === type.variable,
    );
    if (member === undefined) {
      return false;
    }
    this.#onJudged.set(member, [...(this.#onJudged.get(member) ?? []), then]);
    return true;
  }

  /** `type` with the scope's variables as it solved them (`settle`). */
  solved(type: Type): Type {
    return this.#root === undefined ? type : this.#root.solved(type);
  }

  /**
   * Judges every member's postponed arguments while the scope is still current, so what a lambda's
   * body gives joins it; then solves, and completes each member with no scope current.
   */
  settle(through: ScopeSettling, opening?: LocalOpening): void {
    this.#judgeAll();
    this.#solve(opening);
    const solve = (type: Type) => this.solved(type);
    through.suspended(() => {
      for (const write of this.#waiting) {
        write(solve);
      }
      for (const member of this.#members) {
        member.complete();
      }
    });
  }

  /**
   * Solves every variable but those held open (open-locals.ts): the body's, and, for a local's
   * initializer, those in its type nothing bounds; then hands back what it learned of them.
   */
  #solve(opening: LocalOpening | undefined): void {
    const root = this.#root;
    if (root === undefined) {
      return;
    }
    const standing = this.#standing();
    const opened = new Set(
      opening === undefined
        ? []
        : [...unboundVariablesIn(opening.type, root.reading)].filter(
            (variable) => !standing.has(variable),
          ),
    );
    root.solveJointly(this.#settlingOf(), new Set([...standing, ...opened]));
    const locals = opened.size > 0 ? (this.#locals ?? opening?.locals()) : this.#locals;
    locals?.holdOpened(opened, this.#settlingOf());
    const lender = this.#lender ?? locals?.root;
    if (lender !== undefined) {
      root.handBackTo(lender, opened);
    }
  }

  /**
   * `type`, read by a choice made now at `site`, with what it holds settled in the scope's system
   * (settle-now.ts), each placeholder giving what it waits on judged first, as settling would.
   */
  settledNow(type: Type, site: NodeOf<string>, reporting: VariableReporting): Type {
    const system = this.lending;
    if (system === undefined) {
      return type;
    }
    this.#judgeAll(type);
    return settledNow(type, site, {
      system,
      settlingOf: this.#settlingOf(),
      standing: this.#standing(),
      locals: this.#locals,
      reporting,
    });
  }

  /**
   * Judges every placeholder, or every one giving what `waited` waits on, those joining while it
   * runs included: each ready one first; where none is, one waiting on no other, so what it gives
   * reaches those that do; else the first to join.
   */
  #judgeAll(waited?: Type): void {
    for (;;) {
      const waiting = this.#unjudged().filter(
        (member) => waited === undefined || this.#gives(member, waited),
      );
      const next =
        this.#readyOf(waiting) ??
        waiting.find((member) => !this.#waitsOn(member, waiting)) ??
        waiting[0];
      if (next === undefined) {
        return;
      }
      this.#judge(next);
    }
  }

  /** The placeholders not judged yet. */
  #unjudged(): readonly PostponedMember[] {
    return this.#postponed.filter((member) => !this.#judged.has(member));
  }

  /**
   * The first of `waiting` ready to be judged; where none is, once what they wait on is fixed by
   * what else bounds it, so a sibling of a type of its own tells them what they are.
   */
  #readyOf(waiting: readonly PostponedMember[]): PostponedMember | undefined {
    const isReady = (member: PostponedMember) => this.#isReady(member, waiting);
    const ready = waiting.find(isReady);
    const fixed =
      ready === undefined &&
      this.#root?.fixToward(
        waiting.map(({ type }) => type),
        this.#settlingOf(),
        { standing: this.#standing() },
      ) === true;
    return fixed ? waiting.find(isReady) : ready;
  }

  /** Checks `member` with what is known of what is expected of it, its placeholder taken as that. */
  #judge(member: PostponedMember): void {
    this.#judged.add(member);
    const root = this.#root;
    const expectation = this.#expectationOf(member);
    const waited = waitedOnBy(expectation);
    if (root !== undefined && waited !== undefined) {
      root.fixIn(waited, this.#settlingOf(), { standing: this.#standing() });
    }
    const expected =
      expectation === undefined || root === undefined
        ? undefined
        : fixedIn(expectation, root.reading);
    const judgedType = member.judge(expected);
    // One judged in error gives the error type where it goes, so what it would have bounded
    // settles to it, reporting nothing more.
    if (judgedType.kind === 'error') {
      member.inference.abandon(member.type);
    }
    member.inference.settleAs(member.type, judgedType);
    for (const then of this.#onJudged.get(member) ?? []) {
      then(judgedType);
    }
  }

  /**
   * Whether enough is known of what `member` is expected to be: its head; and what it waits on
   * (`waitedOnBy`), none of which is what another of `waiting` gives (`#waitsOn`).
   */
  #isReady(member: PostponedMember, waiting: readonly PostponedMember[]): boolean {
    const root = this.#root;
    const expectation = this.#expectationOf(member);
    const headKnown =
      root !== undefined &&
      expectation !== undefined &&
      !(expectation.kind === 'variable' && root.mentionsVariables(expectation));
    return headKnown && !this.#waitsOn(member, waiting);
  }

  /** Whether what `member` waits on (`waitedOnBy`) is what judging another of `waiting` gives. */
  #waitsOn(member: PostponedMember, waiting: readonly PostponedMember[]): boolean {
    const waited = waitedOnBy(this.#expectationOf(member));
    if (this.#root === undefined || waited === undefined) {
      return false;
    }
    const given = waiting.flatMap((other) => (other === member ? [] : [this.#givenBy(other)]));
    return waitsOn(waited, given, this.#root.reading);
  }

  /** Whether judging `member` gives what `waited` waits on. */
  #gives(member: PostponedMember, waited: Type): boolean {
    const root = this.#root;
    return root !== undefined && waitsOn(waited, [this.#givenBy(member)], root.reading);
  }

  /**
   * What judging `other` bounds: its shape, which building relates to what it builds; as a
   * function, its results, its inputs fixed before; else its placeholder, which it then is.
   */
  #givenBy(other: PostponedMember): Type {
    if (other.shape !== undefined) {
      return other.shape;
    }
    const shape = expectedFunction(this.#expectationOf(other));
    return shape === undefined ? other.type : shape.result;
  }

  /**
   * What the scope knows is expected of `member`: of a union, the one member it can be a value of,
   * as a lambda passed for an optional function is one.
   */
  #expectationOf(member: PostponedMember): Type | undefined {
    const expectation =
      this.#root === undefined
        ? undefined
        : expectationIn(member.type, this.#root.reading, member.standsAlone !== true);
    if (expectation === undefined || expectation.kind !== 'union') {
      return expectation;
    }
    const isOpen = (part: Type) => this.#root?.mentionsVariables(part) === true;
    const taking = membersOf(expectation).filter((each) => member.admits(each, isOpen));
    return taking.length === 1 ? taking[0] : expectation;
  }

  /**
   * `type`, a member's, with what decides each type computed from the scope's variables in it fixed
   * first (`formDecidedBy`), as the banner says: what takes `index(d, "city")` takes the `String?`
   * it reduces to, `T?` then giving `T` a `String`.
   */
  #reducedFirst(type: Type): Type {
    const root = this.#root;
    const computed = computedTypesIn(type).filter((part) => root?.mentionsVariables(part));
    if (root === undefined || computed.length === 0) {
      return type;
    }
    for (const part of computed) {
      const waited = formDecidedBy(part);
      this.#judgeGiving(waited);
      const gifts = this.#unjudged().map((other) => this.#givenBy(other));
      if (root.isBoundedIn(waited) && !waitsOn(waited, gifts, root.reading)) {
        root.fixIn(waited, this.#settlingOf(), { standing: this.#standing() });
      }
    }
    return fixedIn(type, root.reading);
  }

  /** Judges each ready placeholder whose judging gives what `waited` waits on, until none is. */
  #judgeGiving(waited: Type): void {
    for (;;) {
      const waiting = this.#unjudged();
      const next = waiting.find(
        (member) => this.#gives(member, waited) && this.#isReady(member, waiting),
      );
      if (next === undefined) {
        return;
      }
      this.#judge(next);
    }
  }

  /** How each variable of the scope settles, as the member it stands for settles it. */
  #settlingOf(): SettlingOf {
    return Inference.settlingsOf(this.#members);
  }

  /**
   * The variables another system settles, which the scope holds open and never fixes: those it
   * borrowed, and the body's open locals', settled by their own uses (open-locals.ts).
   */
  #standing(): ReadonlySet<OpenKey> {
    return new Set([...this.#borrowed, ...(this.#locals?.held() ?? [])]);
  }

  /** Starts the scope's system as a copy of `lender`'s, every variable of it borrowed. */
  #borrowFrom(lender: Inference): void {
    this.#lender = lender;
    this.#root = lender.lent();
    this.#borrow(this.#root.reading.variables());
    this.#knowLocals();
  }

  /** Notes `variables` as borrowed. */
  #borrow(variables: Iterable<OpenKey>): void {
    for (const variable of variables) {
      this.#borrowed.add(variable);
    }
  }

  /**
   * Takes on the body's open locals' variables the scope's system lacks, as their owner has them,
   * so it holds every one, borrowed.
   */
  #knowLocals(): void {
    const locals = this.#locals;
    const root = this.#root;
    if (locals === undefined || root === undefined || this.knowsAll(locals.held())) {
      return;
    }
    locals.shareWith(root);
    this.#borrow(locals.held());
  }
}
