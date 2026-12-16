/**
 * A constraint scope's placeholders (i2-scope.md §3, ../index.ts): the members it checks once it
 * knows what is expected of them, and the order it judges them in, read off the scope's system.
 * Each ready one goes first; where none is, the scope fixes what they wait on by what else bounds
 * it, then one waiting on no other, then the first to join. What a placeholder is judged to be, its
 * variable is taken as, and what waits on it (`whenJudged`) runs then.
 */

import type { PostponedMember } from '../../../../contexts/body/scopes.ts';
import { expectedFunction } from '../../../../types/fitting/expected.ts';
import type { Inference } from '../../../../types/inference/infer.ts';
import type { SettlingOf } from '../../../../types/inference/settling/settle.ts';
import { expectationIn, fixedIn, waitsOn } from '../../../../types/inference/system-reading.ts';
import { mentionsAnyOf, openKeysIn } from '../../../../types/parts/type-parts.ts';
import type { OpenKey, Type } from '../../../../types/type/index.ts';
import { membersOf } from '../../../../types/type/index.ts';
import { waitedOnBy } from './waited-on.ts';

/** What judging a scope's placeholders reads of the scope. */
export interface PlaceholderScope {
  /** The scope's system, which the placeholders' inferences live in. */
  readonly root: () => Inference | undefined;
  readonly settlingOf: () => SettlingOf;
  /** The variables another system settles, which fixing here never fixes. */
  readonly standing: () => ReadonlySet<OpenKey>;
}

export class ScopePlaceholders {
  readonly #scope: PlaceholderScope;
  readonly #postponed: PostponedMember[] = [];
  readonly #judged = new Set<PostponedMember>();
  /** What waits for a placeholder to be judged, with what it was judged to be (`whenJudged`). */
  readonly #onJudged = new Map<PostponedMember, ((judged: Type) => void)[]>();

  constructor(scope: PlaceholderScope) {
    this.#scope = scope;
  }

  /** Takes `member`, whose inference the scope's system holds, to judge. */
  add(member: PostponedMember): void {
    this.#postponed.push(member);
  }

  /** What judging each placeholder not judged yet bounds (`#givenBy`). */
  gifts(): readonly Type[] {
    return this.#unjudged().map((other) => this.#givenBy(other));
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

  /**
   * Judges every placeholder, or every one giving what `waited` waits on, those joining while it
   * runs included: each ready one first; where none is, one waiting on no other, so what it gives
   * reaches those that do; else the first to join.
   */
  judgeAll(waited?: Type): void {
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
      this.#scope.root()?.fixToward(
        waiting.map(({ type }) => type),
        this.#scope.settlingOf(),
        { standing: this.#scope.standing() },
      ) === true;
    return fixed ? waiting.find(isReady) : ready;
  }

  /** Checks `member` with what is known of what is expected of it, its placeholder taken as that. */
  #judge(member: PostponedMember): void {
    this.#judged.add(member);
    const root = this.#scope.root();
    const expectation = this.#expectationOf(member);
    const waited = waitedOnBy(expectation);
    if (root !== undefined && waited !== undefined) {
      root.fixIn(waited, this.#scope.settlingOf(), { standing: this.#scope.standing() });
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
    const root = this.#scope.root();
    const expectation = this.#expectationOf(member);
    const headKnown =
      root !== undefined &&
      expectation !== undefined &&
      !(expectation.kind === 'variable' && root.mentionsVariables(expectation));
    return headKnown && !this.#waitsOn(member, waiting);
  }

  /** Whether what `member` waits on (`waitedOnBy`) is what judging another of `waiting` gives. */
  #waitsOn(member: PostponedMember, waiting: readonly PostponedMember[]): boolean {
    const root = this.#scope.root();
    const waited = waitedOnBy(this.#expectationOf(member));
    if (root === undefined || waited === undefined) {
      return false;
    }
    const given = waiting.flatMap((other) => (other === member ? [] : [this.#givenBy(other)]));
    return waitsOn(waited, given, root.reading);
  }

  /** Whether judging `member` gives what `waited` waits on. */
  #gives(member: PostponedMember, waited: Type): boolean {
    const root = this.#scope.root();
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
    const root = this.#scope.root();
    const expectation =
      root === undefined
        ? undefined
        : expectationIn(member.type, root.reading, member.standsAlone !== true);
    if (expectation === undefined || expectation.kind !== 'union') {
      return expectation;
    }
    const isOpen = (part: Type) => root?.mentionsVariables(part) === true;
    const taking = membersOf(expectation).filter((each) => member.admits(each, isOpen));
    return taking.length === 1 ? taking[0] : expectation;
  }

  /** Judges each ready placeholder whose judging gives what `waited` waits on, until none is. */
  judgeGiving(waited: Type): void {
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
}
