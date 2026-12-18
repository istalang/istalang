/**
 * A call of a function value an instance holds, the caller's own or one it was spawned from, run at
 * once in its holder, as a function bound in an instance's slot (slots.ts) answers the calls of the
 * instances spawned from it (§18): the holder plays the host, as a host's extern is called (§17.3).
 *
 * - **Across instances** the call is an input of the holder's segment (world.ts `callIn`), so a
 *   segment of the holder run again from its snapshot (§14) answers it again. The caller's segment
 *   run again calls again, as it calls a host's extern again: an effect of the holder's stays.
 * - **Host values cross as their host's JSON.** The function takes and gives a host value as JSON
 *   and never disposes it; what it gives arrives as the caller's resource for that
 *   JSON (`Resources.of`), which the caller alone disposes (§16). `testing.handle` makes such JSON.
 * - **Other values** pass as they are within one instance; between two, only sendable ones cross,
 *   copied, so neither shares a composite with the other (§17.1).
 * - **A future the function gives** is followed by one of the caller's, settled as a call into the
 *   holder is answered (invocations.ts): within one instance in the same event, across two as a turn
 *   of its own, in whichever run of the caller's instance it lands in. A run of either read back from
 *   its snapshot carries it on: the holder's by the invocation, kept by its future's id; the caller's
 *   by the run it replaces handing on what follows (`HeldCalls.succeededBy`).
 * - **Taking.** Following within one instance is waiting on the future. Across instances it is only
 *   while the caller's code waits on its follower so that it may take what it gives (prelude
 *   `_taken`), which the caller's run reads of each follower its code came to wait on
 *   (`cameToWait`) as it has run what it had ready, and tells the holder as a turn of its own each
 *   time it changes: so a take the holder's future gave decides only then (§15.1, §15.4), what runs
 *   as the holder's own code comes to wait on it running as the caller comes to wait, and the
 *   holder's segment run again decides alike. The holder lets go of its future once it settles, or
 *   once the caller lets go of its follower first, as a host frees what a disposed future waited
 *   on: a receive the caller never waited on, or lost a `select` with, takes nothing.
 */

import { isResourceType } from '../../../definition/tables/type-facts.ts';
import { externValue } from '../../../definition/values/builders.ts';
import { copied, replacingParts } from '../../../definition/values/replacing.ts';
import type { ExternValue, Value } from '../../../definition/values/values.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { Panic } from '../../natives/panic.ts';
import { Future } from '../objects/future.ts';
import { Resource } from '../objects/resource.ts';
import { RunObject } from '../objects/run-object.ts';
import type { Run } from '../run.ts';
import type { InvocationEnd } from './instances.ts';
import type { Invocation } from './invocations.ts';

/** A function bound to entry `target` and the instance holding it, which may be the caller's own. */
export interface HeldFunction {
  readonly holder: string;
  readonly target: number;
}

/** What `held` gives `caller`'s call with `passed`, made the caller's own. */
export function calledIn(caller: Run, held: HeldFunction, passed: readonly Value[]): Value {
  const within = held.holder === caller.instance.name;
  const call = new HeldCall(held.target, passed, within);
  if (within) {
    call.answerIn(caller);
  } else {
    caller.world.callIn(held.holder, (holder) => call.answerIn(holder));
  }
  return call.answerFor(caller);
}

/** How a call was answered, as its holder first answered it. */
type Answered =
  | { readonly kind: 'value'; readonly value: Value }
  | { readonly kind: 'future' }
  | { readonly kind: 'panicked'; readonly holder: string };

/**
 * One call of a held function: answered in each run of the holder applying it, the first answer the
 * caller's; a future answer followed by a future of the caller's, in whichever run of either
 * instance now holds each end (the banner).
 */
export class HeldCall {
  readonly #target: number;
  readonly #within: boolean;
  /** What it passes, as it crosses: its host values as JSON, and sendable across instances. */
  readonly #sent: readonly Value[];
  readonly #invocation: Invocation;
  #answered: Answered | undefined;
  /** The run of the holder that last answered it with a future, and that future. */
  #holder: { readonly run: Run; readonly answer: Future } | undefined;
  /** The run of the caller following its answer, and the future following it there. */
  #follower: { readonly run: Run; readonly future: Future } | undefined;
  /** What its answer settled with, crossed, once it did. */
  #settled: { readonly value: Value } | undefined;
  /**
   * How the caller's run asks whether its code still waits on the follower (prelude `_taken`), once
   * it came to wait on it; what it last told the holder; whether it let go of the follower.
   */
  #taken: Value | undefined;
  #watched: boolean;
  #told: boolean;
  #released: boolean;
  /** Whether the holder hears its caller waiting: what a turn last told it (the banner). */
  #waitedHere: boolean;

  constructor(target: number, passed: readonly Value[], within: boolean) {
    this.#target = target;
    this.#within = within;
    this.#watched = false;
    this.#told = false;
    this.#released = false;
    this.#waitedHere = false;
    this.#sent = passed.map((each) => crossing(each, within, hostJson));
    this.#invocation = {
      answer: (end) => this.#answeredWith(end),
      root: false,
      hears: () => false,
      waited: () => within || this.#waitedHere,
    };
  }

  /** Answers it in `holder`, a run of the holder's instance: the first answer is the caller's. */
  answerIn(holder: Run): void {
    const within = this.#within;
    const given = this.#sent.map((each) => holder.lifetimes.adopt(within ? each : copied(each)));
    const called = boundIn(holder, this.#target);
    // A run applying a call from elsewhere runs it as a call of its own, as a readied callback is.
    const answer = within
      ? holder.callValue(called, given)
      : holder.executions.asCall(() => holder.callValue(called, given));
    holder.lifetimes.letGo(...given);
    if (answer === undefined) {
      // The function panicked, ending the holder's instance; the call it answered ends with it.
      this.#answered ??= { kind: 'panicked', holder: holder.instance.name };
      return;
    }
    if (!(answer instanceof Future)) {
      this.#answered ??= { kind: 'value', value: crossing(answer as Value, within, hostJson) };
      holder.lifetimes.letGo(answer as Value);
      return;
    }
    this.#answered ??= { kind: 'future' };
    this.#holder = { run: holder, answer };
    holder.invocations.attach(answer, this.#invocation);
    if (this.#released) {
      holder.invocations.withdraw(this.#invocation);
    } else if (within || this.#waitedHere) {
      servedIn(holder, answer);
    }
  }

  /** What the caller's call gives, in `caller`, once its holder answered it. */
  answerFor(caller: Run): Value {
    const answered = this.#answered ?? unreachable('A held call is answered as it is made.');
    switch (answered.kind) {
      case 'panicked':
        throw new Panic(`The instance ${answered.holder} holding the called function panicked.`);
      case 'value':
        return caller.lifetimes.adopt(this.#arrivedIn(caller, answered.value));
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

  /**
   * Whether nothing is left to tell or answer: the caller let go of its follower, or, across
   * instances, the holder's answer is on its way to it. Within one instance each run of it answers
   * its own follower again (`#answeredWith`).
   */
  get done(): boolean {
    return this.#released || (!this.#within && this.#settled !== undefined);
  }

  /** Whether the caller's code came to wait on its follower, across instances. */
  get watched(): boolean {
    return this.#watched;
  }

  /**
   * Hears the caller's code came to wait on its follower, `taken` asking whether it still does;
   * whether its holder is told so, as one across instances is.
   */
  cameToWait(taken: Value | undefined): boolean {
    if (!this.#within) {
      this.#watched = true;
      this.#taken ??= taken;
    }
    return this.#watched;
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
      this.#toHolder(caller, waits, (run, answer) => {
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
    if (this.#within) {
      this.#holder?.run.invocations.withdraw(this.#invocation);
    } else {
      const caller = this.#follower?.run ?? unreachable('A held call let go of was followed.');
      this.#toHolder(caller, false, (run) => run.invocations.withdraw(this.#invocation));
    }
  }

  /**
   * A turn on its answer in whichever run of the holder takes it, telling it whether `waits`: an
   * effect of `caller`'s segment, which leaves it as that commits (§14), so a segment run again
   * tells only what its committed run did.
   */
  #toHolder(caller: Run, waits: boolean, turn: (run: Run, answer: Future) => void): void {
    caller.world.whenCommitted(caller, () => {
      const holder = this.#holder ?? unreachable('A followed held call was answered by a future.');
      holder.run.arrivals.arrive(holder.answer, (run, answer) => {
        this.#waitedHere = waits;
        turn(run, answer);
      });
    });
  }

  /**
   * Settles the follower with what the holder's run answered: each time within one instance, where
   * a run read back answers its own follower again; once across two, the caller's runs handing it
   * on (arrivals.ts).
   */
  #answeredWith(end: InvocationEnd): void {
    // A holder that ends first leaves its follower pending, as a host that never fills one does.
    if (end.kind !== 'returned' || (!this.#within && this.#settled !== undefined)) {
      return;
    }
    this.#settled = { value: crossing(end.value, this.#within, hostJson) };
    if (this.#follower !== undefined) {
      this.#settleFollower(this.#settled.value);
    }
  }

  /** Settles the follower with `sent`: in the same event within one instance, else as a turn. */
  #settleFollower(sent: Value): void {
    const { run, future } = this.#follower ?? unreachable('A held call settles what follows it.');
    if (this.#within) {
      run.settleArrived(future, this.#arrivedIn(run, sent));
    } else {
      run.arrivals.arrive(future, (landed, target) => {
        landed.settleArrived(target, this.#arrivedIn(landed, sent));
      });
    }
  }

  /** `sent`, as it arrives in `caller`: a copy of it across instances (§17.1). */
  #arrivedIn(caller: Run, sent: Value): Value {
    return arrived(caller, this.#within ? sent : copied(sent), this.#within);
  }
}

/**
 * Runs, in `run`, what runs as its own code comes to wait on `answer`, if it is pending, as the
 * prelude's `onAwait` does: so a slot serves a take the function gave (§15.1), and an answer
 * following another instance's in turn tells that one.
 */
function servedIn(run: Run, answer: Future): void {
  if (answer.settled) {
    return;
  }
  run.heldCalls.cameToWait(answer, undefined);
  if (answer.waiting !== undefined) {
    run.lifetimes.letGo(run.callValue(answer.waiting.awaited, []) as Value);
  }
}

/** The function bound to entry `target` in `run`, the holder. */
function boundIn(run: Run, target: number): Value {
  return run.slots.boundHere(target) ?? unreachable('A held call is made of a bound function.');
}

/** `value`, given by the holder, as it arrives in `caller`: each host value in it the caller's own. */
function arrived(caller: Run, value: Value, within: boolean): Value {
  return crossing(value, within, (part) =>
    isResourceType(caller.tables.types, part.type)
      ? (caller.resources.of(part.type, part.payload, () => caller.newId()) as unknown as Value)
      : part,
  );
}

/**
 * `value` crossing between a caller and the holder, rebuilt: each host value in it, as its host's
 * JSON, made what `hosted` makes it; any other handle kept `within` one instance, else refused (§18).
 */
function crossing(value: Value, within: boolean, hosted: (part: ExternValue) => Value): Value {
  return replacingParts(value, (part) => {
    if (part instanceof Resource) {
      return hosted(externValue(part.type, part.payload));
    }
    if (part instanceof RunObject) {
      if (within) {
        return part as unknown as Value;
      }
      throw new Panic(
        'A function another instance holds takes and gives only sendable values (§18).',
      );
    }
    return part.kind === 'extern' ? hosted(part) : undefined;
  });
}

/** A host value left as its host's JSON. */
function hostJson(part: ExternValue): Value {
  return part;
}
