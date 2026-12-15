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
 * - A body's open locals (open-locals.ts) stay open: the scope's system starts as a copy of theirs,
 *   leaves them unsolved, and hands back what it learned of them. A local's initializer's scope
 *   leaves open what nothing bounds in its type, for the local's uses to decide (Rule 3).
 */

import type { PostponedMember, ScopeMember } from '../../../contexts/body/scopes.ts';
import { builtFrom, expectedFunction } from '../../../types/fitting/expected.ts';
import { Inference } from '../../../types/inference/infer.ts';
import type { SettlingOf } from '../../../types/inference/settling/settle.ts';
import {
  expectationIn,
  fixedIn,
  unboundVariablesIn,
  waitsOn,
} from '../../../types/inference/system-reading.ts';
import { computedTypesIn, mentionsAnyOf, openKeysIn } from '../../../types/parts/type-parts.ts';
import { formDecidedBy, isComputed } from '../../../types/type/computed-types.ts';
import type { OpenKey, Type } from '../../../types/type/index.ts';
import { membersOf } from '../../../types/type/index.ts';
import { tupleType } from '../../../types/type/tuples.ts';
import type { OpenLocals } from './open-locals.ts';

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
  #root: Inference | undefined;
  readonly #members: ScopeMember[] = [];
  readonly #postponed: PostponedMember[] = [];
  readonly #judged = new Set<PostponedMember>();
  /** What waits for a placeholder to be judged, with what it was judged to be (`whenJudged`). */
  readonly #onJudged = new Map<PostponedMember, ((judged: Type) => void)[]>();
  /** What waits for the scope to be solved: records written open, reports of calls not made. */
  readonly #waiting: ((solved: (type: Type) => Type) => void)[] = [];

  constructor(locals?: OpenLocals) {
    this.#locals = locals;
    this.#root = locals?.copy();
  }

  /** Incorporates local declarations and uses made while this scope was suspended for statements. */
  includeLocals(locals: OpenLocals | undefined): void {
    if (locals !== undefined) {
      this.#locals = locals;
      if (this.#root === undefined) {
        this.#root = locals.copy();
      } else {
        locals.shareWith(this.#root);
      }
    }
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
    return this.#reducedFirst(member.type);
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
    return this.#root?.fixDefaults(types, this.#settlingOf()) === true;
  }

  /** Runs `work` once the scope is solved, with its types as solved, before its members complete. */
  whenSolved(work: (solved: (type: Type) => Type) => void): void {
    this.#waiting.push(work);
  }

  /** Whether `type` mentions a variable of this scope. */
  holds(type: Type): boolean {
    return this.#root?.mentionsVariables(type) === true;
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
    const held = this.#locals?.held() ?? new Set<OpenKey>();
    const opened = new Set(
      opening === undefined
        ? []
        : [...unboundVariablesIn(opening.type, root.reading)].filter(
            (variable) => !held.has(variable),
          ),
    );
    root.solveJointly(this.#settlingOf(), new Set([...held, ...opened]));
    const locals = opened.size > 0 ? (this.#locals ?? opening?.locals()) : this.#locals;
    locals?.takeBack(root, opened, this.#settlingOf());
  }

  /**
   * Judges every placeholder, those joining while it runs included: each ready one first; where
   * none is, one waiting on no other, so what it gives reaches those that do; else the first to
   * join.
   */
  #judgeAll(): void {
    for (;;) {
      const waiting = this.#unjudged();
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
      root.fixIn(waited, this.#settlingOf());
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
        root.fixIn(waited, this.#settlingOf());
      }
    }
    return fixedIn(type, root.reading);
  }

  /** Judges each ready placeholder whose judging gives what `waited` waits on, until none is. */
  #judgeGiving(waited: Type): void {
    const root = this.#root;
    const gives = (member: PostponedMember) =>
      root !== undefined && waitsOn(waited, [this.#givenBy(member)], root.reading);
    for (;;) {
      const waiting = this.#unjudged();
      const next = waiting.find((member) => gives(member) && this.#isReady(member, waiting));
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
}

/**
 * What must be fixed before a value can be checked against `expectation`: a function's inputs, and
 * what decides the type a computed one reduces to (`formDecidedBy`); undefined for any other.
 */
function waitedOnBy(expectation: Type | undefined): Type | undefined {
  const shape = expectedFunction(expectation);
  if (shape !== undefined) {
    return inputsOf(shape);
  }
  const target = builtFrom(expectation);
  return target !== undefined && isComputed(target) ? formDecidedBy(target) : undefined;
}

/** What a function of `shape` takes: its parameters' types and its pack, as one tuple. */
function inputsOf(shape: NonNullable<ReturnType<typeof expectedFunction>>): Type {
  return tupleType([
    ...shape.parameters.map((parameter) => parameter.type),
    ...(shape.pack === undefined ? [] : [shape.pack]),
  ]);
}
