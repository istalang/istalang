/**
 * A call of a function another instance, one the caller was spawned from, holds (§18), made as a
 * host's extern is called (§17.3): an input of the holder's segment (world.ts `callIn`), applied
 * again by each run of the holder running that segment again (§14), the first answer the caller's.
 * The caller's segment run again calls again: an effect on the holder stays, as a host's does.
 *
 * - **A future it answers with** is answered as a call into the holder is (an `Invocation`), so a
 *   run of the holder read back from its snapshot answers it alike, told where it now runs
 *   (`readBack`). One of the caller's follows it, settled as a turn of its own in whichever run of
 *   the caller's instance it lands in (arrivals.ts); a run of the caller read back in that one's
 *   stead takes the follower over (followers.ts).
 * - **Taking.** The holder serves a take its future gave only while the caller's code waits on the
 *   follower so that it may take what it gives (prelude `_taken`), which the caller's run reads, of
 *   each follower its code came to wait on, as it has run what it had ready (`tellWaits`). What it
 *   reads, and the caller letting go of the follower, reach the holder as inputs of its segment, sent
 *   as the caller's segment commits (world.ts `whenCommitted`): so a discarded segment of the
 *   caller tells nothing, and the holder hears them only as its own inputs, at the same place in
 *   each run of its segment. A receive the caller never waited on, or lost a `select` with, takes
 *   nothing; the holder lets go of its future once it settles, or once the caller lets go first.
 */

import { copied } from '../../../../definition/values/replacing.ts';
import type { Value } from '../../../../definition/values/values.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { Future } from '../../objects/future.ts';
import type { Run } from '../../run.ts';
import type { InvocationEnd } from '../instances.ts';
import type { Invocation } from '../invocations.ts';
import { answerOf, callerHearsNothing, holderPanicked, servedIn } from './answering.ts';
import { arrived, crossed } from './crossing.ts';

/** How the holder first answered a call: the caller's answer. */
type Answered =
  | { readonly kind: 'value'; readonly value: Value }
  | { readonly kind: 'future' }
  | { readonly kind: 'panicked'; readonly holder: string };

/** One call of a function another instance holds (the banner). */
export class HeldCall implements Invocation {
  readonly root = false;
  readonly hears = callerHearsNothing;
  readonly #holder: string;
  readonly #target: number;
  /** What it passes, crossed: sendable, its host values as JSON; each run of the holder a copy. */
  readonly #sent: readonly Value[];
  #answered: Answered | undefined;
  /** The future the holder answered with, in the run of the holder that last answered it. */
  #answer: Future | undefined;
  /** What the holder's future settled with, crossed, once it did. */
  #settled: { readonly value: Value } | undefined;
  /** The future following the answer, in the run of the caller now following it. */
  #follower: { readonly run: Run; readonly future: Future } | undefined;
  /**
   * The caller's side: how its run asks whether its code waits on the follower (prelude `_taken`),
   * once it came to wait on it; what it last told the holder; whether it let go of the follower.
   */
  #taken: Value | undefined;
  #watched: boolean;
  #told: boolean;
  #released: boolean;
  /**
   * The holder's side: whether its caller waits, as the last input the holder applied said, and as
   * it said when the holder last committed, which a run read back from that commit resumes from.
   */
  #waitedHere: boolean;
  #waitedAtCommit: boolean;

  constructor(holder: string, target: number, passed: readonly Value[]) {
    this.#holder = holder;
    this.#target = target;
    this.#sent = passed.map((each) => crossed(each, false));
    this.#watched = false;
    this.#told = false;
    this.#released = false;
    this.#waitedHere = false;
    this.#waitedAtCommit = false;
  }

  /** Answers it in `holder`, a run of the holder's instance: the first answer is the caller's. */
  answerIn(holder: Run): void {
    const answer = answerOf(holder, this.#target, this.#sent.map(copied), true);
    if (answer === undefined) {
      this.#answered ??= { kind: 'panicked', holder: holder.instance.name };
      return;
    }
    if (!(answer instanceof Future)) {
      this.#answered ??= { kind: 'value', value: crossed(answer, false) };
      holder.lifetimes.letGo(answer);
      return;
    }
    this.#answered ??= { kind: 'future' };
    this.#answer = answer;
    // The holder hears its caller wait, or let go, only by the inputs that come after this one.
    this.#waitedHere = false;
    holder.invocations.attach(answer, this);
  }

  /** What the caller's call gives, in `caller`, once its holder answered it. */
  answerFor(caller: Run): Value {
    const answered = this.#answered ?? unreachable('A held call is answered as it is made.');
    switch (answered.kind) {
      case 'panicked':
        throw holderPanicked(answered.holder);
      case 'value':
        return caller.lifetimes.adopt(arrived(caller, copied(answered.value), false));
      case 'future': {
        const future = new Future(caller.newId());
        this.followIn(caller, future);
        if (this.#settled !== undefined) {
          this.#settleFollower(this.#settled.value);
        }
        return caller.lifetimes.adopt(future as unknown as Value);
      }
      default: {
        const unhandled: never = answered;
        return unhandled;
      }
    }
  }

  /**
   * Has `future`, of `caller`, follow its answer: one it made, or one read back in its stead, which
   * what settled it already reaches as it reaches the run it replaces (arrivals.ts).
   */
  followIn(caller: Run, future: Future): void {
    this.#follower = { run: caller, future };
    caller.heldCalls.following(future, this);
    future.cancels.push(() => this.release());
  }

  /** Whether its answer is on its way to the caller, or the caller let go of it: nothing to tell. */
  get done(): boolean {
    return this.#released || this.#settled !== undefined;
  }

  /** Whether the caller's code came to wait on its follower. */
  get watched(): boolean {
    return this.#watched;
  }

  /** Hears the caller's code came to wait on its follower, `taken` asking whether it still does. */
  cameToWait(taken: Value | undefined): void {
    this.#watched = true;
    this.#taken ??= taken;
  }

  /**
   * Tells the holder, if it changed, whether the caller's code waits on `follower`, of `caller`, so
   * that it takes what it gives: as `#taken` reads it, else as an invocation's caller waits on it.
   */
  tellWaits(caller: Run, follower: Future): void {
    if (!this.#watched || this.done) {
      return;
    }
    const taken = this.#taken;
    const waits =
      taken === undefined
        ? caller.invocations.follows(follower)
        : caller.executions.asCall(() => caller.callValue(taken, [follower])) === true;
    if (waits !== this.#told) {
      this.#told = waits;
      this.#toHolder(caller, (run, answer) => {
        this.#waitedHere = waits;
        if (waits) {
          servedIn(run, answer);
        }
      });
    }
  }

  /** Lets go of its answer in the holder, as the caller lets go of its follower first. */
  release(): void {
    if (this.#released) {
      return;
    }
    this.#released = true;
    const caller = this.#follower?.run ?? unreachable('A held call let go of was followed.');
    this.#toHolder(caller, (run) => {
      this.#waitedHere = false;
      run.invocations.withdraw(this);
    });
  }

  // As a call into the holder (`Invocation`).

  answer(end: InvocationEnd): void {
    // A holder that ends first leaves its follower pending, as a host that never fills one does.
    if (end.kind !== 'returned' || this.#settled !== undefined) {
      return;
    }
    this.#settled = { value: crossed(end.value, false) };
    if (this.#follower !== undefined) {
      this.#settleFollower(this.#settled.value);
    }
  }

  waited(): boolean {
    return this.#waitedHere;
  }

  /**
   * Answers, from now on, in `run`, read back from the holder's snapshot, its future there, hearing
   * its caller as the holder did at that commit: what its segment run again heard since, it hears
   * again as its inputs are applied again.
   */
  readBack(_run: Run, answer: Future): void {
    this.#answer = answer;
    this.#waitedHere = this.#waitedAtCommit;
  }

  committed(): void {
    this.#waitedAtCommit = this.#waitedHere;
  }

  /**
   * An input of the holder's segment, applying `apply` to the holder's run and its future there,
   * sent as `caller`'s segment commits (the banner).
   */
  #toHolder(caller: Run, apply: (run: Run, answer: Future) => void): void {
    caller.world.whenCommitted(caller, () => {
      caller.world.callIn(this.#holder, (run) => {
        apply(run, this.#answer ?? unreachable('A followed held call was answered by a future.'));
      });
    });
  }

  /** Settles the follower with `sent` as a turn of its own, in whichever run of the caller it lands. */
  #settleFollower(sent: Value): void {
    const { run, future } = this.#follower ?? unreachable('A held call settles what follows it.');
    run.arrivals.arrive(future, (landed, target) => {
      landed.settleArrived(target, arrived(landed, copied(sent), false));
    });
  }
}
