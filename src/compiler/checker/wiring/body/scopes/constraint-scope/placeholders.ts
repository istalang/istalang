/**
 * A constraint scope's placeholders (i2-scope.md §3, ../index.ts): the members it checks once it
 * knows what is expected of them, and the order it judges them in, read off the scope's system.
 * Each ready one goes first; where none is, the scope fixes what they wait on by what else bounds
 * it, then one waiting on no other, then the first to join. What a placeholder is judged to be, its
 * variable is taken as, and what waits on it (`whenJudged`) runs then.
 */

import type { PostponedMember } from '../../../../contexts/body/scopes.ts';
import { expectedFunction } from '../../../../types/fitting/expected/index.ts';
import type { Inference } from '../../../../types/inference/infer.ts';
import type { SettlingOf } from '../../../../types/inference/settling/settle.ts';
import { expectationIn, fixedIn, waitsOn } from '../../../../types/inference/system-reading.ts';
import { mentionsAnyOf, openKeysIn } from '../../../../types/parts/type-parts.ts';
import type { Type } from '../../../../types/type/index.ts';
import { membersOf } from '../../../../types/type/index.ts';
import { waitedOnBy } from './waited-on.ts';

/** What judging a scope's placeholders reads of the scope. */
export interface PlaceholderScope {
  /** The scope's system, which the placeholders' inferences live in. */
  readonly root: () => Inference | undefined;
  /** How the scope settles its variables; its system never fixes one another settles. */
  readonly settlingOf: () => SettlingOf;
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
   * Judges every placeholder, or every one `waited` needs (`#reaching`), those joining while it
   * runs included, until none is left: each ready one first; where none is, unless `readyOnly`,
   * one waiting on no other, so what it gives reaches those that do, else the first to join. A
   * choice made now takes them all (settle-now.ts); reducing a computed type only the ready ones.
   */
  judge(waited?: Type, readyOnly = false): void {
    for (;;) {
      const unjudged = this.#unjudged();
      const giving = waited === undefined ? unjudged : this.#reaching(waited, unjudged);
      const next = readyOnly
        ? giving.find((member) => this.#isReady(member, unjudged))
        : (this.#readyOf(giving) ??
          giving.find((member) => !this.#waitsOn(member, giving)) ??
          giving[0]);
      if (next === undefined) {
        return;
      }
      this.#judge(next);
    }
  }

  /**
   * Those of `unjudged` whose judging `waited` needs: each giving what it waits on, and each giving
   * what one of those waits on in turn, so none is judged before what tells it what it is.
   */
  #reaching(waited: Type, unjudged: readonly PostponedMember[]): readonly PostponedMember[] {
    const reaching = new Set(unjudged.filter((member) => this.#gives(member, waited)));
    // A set visits what is added while it is walked, so this ends once nothing more is waited on.
    for (const member of reaching) {
      for (const other of unjudged) {
        if (!reaching.has(other) && this.#waitsOn(member, [other])) {
          reaching.add(other);
        }
      }
    }
    return unjudged.filter((member) => reaching.has(member));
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
      root.fixIn(waited, this.#scope.settlingOf());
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

  /**
   * Whether judging `member` gives what `waited` waits on: what it bounds (`#givenBy`), or its
   * placeholder, which judging settles, as a variable a choice made now reads is related to it.
   */
  #gives(member: PostponedMember, waited: Type): boolean {
    const root = this.#scope.root();
    const given = [member.type, this.#givenBy(member)];
    return root !== undefined && waitsOn(waited, given, root.reading);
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
        : expectationIn(member.type, root.reading, member.standsAlone === true ? 'typed' : 'all');
    if (expectation === undefined || expectation.kind !== 'union') {
      return expectation;
    }
    const isOpen = (part: Type) => root?.mentionsVariables(part) === true;
    const taking = membersOf(expectation).filter((each) => member.admits(each, isOpen));
    return taking.length === 1 ? taking[0] : expectation;
  }
}
