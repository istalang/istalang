/**
 * Instances (§14, §17.1): what one run drives. Every execution belongs to one, and what code asks of
 * "itself" — its name, its context constants (§7.1), its random draws (§19.2) — is its instance's.
 *
 * - The **root** is the live run a host started (proposal 8): it never commits, and its panic ends
 *   the run.
 * - A **context** is an ista instance named by key in a store (§17.1), made by the first call into
 *   it; each call is an invocation running a function in it, answered with `Ok` of what it gave or,
 *   once the context panics, `Err` of its panic. Its panic ends it and every call still waiting, and
 *   no other instance. A call from a run of another program than the context's is answered `Err` at
 *   once (§14): its function id names code of its own program alone.
 * - A **spawned** instance (§17.1) runs a function of its parent's as an instance of its own, named
 *   after its parent; its end settles what waits on its `result()`.
 */

import { arrayValue, tupleValue } from '../../../definition/values/builders.ts';
import type { Value } from '../../../definition/values/values.ts';
import type { Persistence } from '../../../foundation/language/well-known/marks.ts';
import type { Future } from '../objects/future.ts';
import { ContextConstants } from './context-constants.ts';

/**
 * An instance's state: running, or ended with what it gave, and that outcome's JSON as a host reads
 * it (`plainOfJson`) when a codec writes it, or the panic that ended it.
 */
export type InstanceEnd =
  | { readonly kind: 'finished'; readonly outcome: Value; readonly encoded?: unknown }
  | { readonly kind: 'panicked'; readonly message: string; readonly trace: string };

/**
 * What waits on an instance's end, told how it ended; whether its panic is heard there (§17.1), which
 * stops once its caller lets go of the call.
 */
interface EndWatcher {
  readonly answer: (end: InvocationEnd) => void;
  readonly hears: () => boolean;
}

export class Instance {
  readonly name: string;
  /** Whether it commits at every wait: ista code's instance, not the live run. */
  readonly durable: boolean;
  /** The instances it was spawned from, nearest first (§17.1); none for a live run or a context. */
  readonly lineage: readonly string[];
  readonly contextConstants = new ContextConstants();
  /**
   * How many numbers of its sequence it took: a random draw takes the next (§19.2), as an effect
   * key does (§17.3), so a segment run again takes the same ones.
   */
  sequence = 0;

  /** The next number of its sequence, taken. */
  nextInSequence(): number {
    this.sequence += 1;
    return this.sequence - 1;
  }
  /** How many instances it spawned, which names the next. */
  spawned = 0;
  end: InstanceEnd | undefined;
  /** Whether a call into it was waiting as it ended, to hear its panic (§17.1). */
  heard = false;
  /** What waits on its end: the calls into it still waiting. */
  readonly endWatchers: EndWatcher[] = [];
  /** The futures of the calls into it still waiting, each answered once its invocation ends. */
  readonly calls = new Set<Future>();

  constructor(name: string, durable: boolean, lineage: readonly string[] = []) {
    this.name = name;
    this.durable = durable;
    this.lineage = lineage;
  }

  /** The kind of async code it runs (§17.1): ista code in an ista instance, live code in a live run. */
  get kind(): Persistence {
    return this.durable ? 'ista' : 'live';
  }

  /** Ends the instance as `end` says, telling everything waiting on it. */
  ended(end: InstanceEnd): void {
    if (this.end !== undefined) {
      return;
    }
    this.end = end;
    this.heard = this.endWatchers.some((watcher) => watcher.hears());
    const told = toldOf(this.name, end);
    for (const watcher of this.endWatchers.splice(0)) {
      watcher.answer(told);
    }
  }

  /** How a call into it, waiting or arriving after, is told it ended (§17.1); none while it runs. */
  endTold(): InvocationEnd | undefined {
    return this.end === undefined ? undefined : toldOf(this.name, this.end);
  }
}

/**
 * How a call into `instance` is told it ended as `end` says: a call still waiting as its instance
 * finishes, or arriving after, is answered by nothing it gave (§17.1), never by the instance's own
 * outcome, which only its spawner reads (`instanceEnding`).
 */
function toldOf(instance: string, end: InstanceEnd): InvocationEnd {
  return end.kind === 'finished' ? { kind: 'unanswered', instance } : end;
}

/**
 * How an instance or a call into it ended, as a wait on it is told (§17.1): what it gave alone, or none
 * with its panic's message and trace, which the std's Istalang makes the `Result` code reads.
 */
export function instanceEnding(end: ContextCallEnd | InstanceEnd): Value {
  const tuple = (outcome: readonly Value[], message: string, trace: string): Value =>
    tupleValue([arrayValue([...outcome]), message, trace]);
  switch (end.kind) {
    case 'finished':
      return tuple([end.outcome], '', '');
    case 'returned':
      return tuple([end.value], '', '');
    case 'unanswered':
      return tuple([], `The context '${end.instance}' has ended.`, '');
    case 'otherProgram':
      return tuple([], `The context '${end.instance}' runs another program.`, '');
    default:
      return tuple([], end.message, end.trace);
  }
}

/**
 * How an invocation in an instance ended: what it gave, with what holds it (its call's future, or
 * the value itself where a plain call gave it at once), held only while it is answered but by the
 * root's answer (invocations.ts); unanswered, its instance `instance` having
 * finished first; or its instance's panic.
 */
export type InvocationEnd =
  | Extract<InstanceEnd, { kind: 'panicked' }>
  | { readonly kind: 'returned'; readonly value: Value; readonly holder: Value }
  | { readonly kind: 'unanswered'; readonly instance: string };

/**
 * How a call into a context ended: how its invocation there ended, or none ran, the context running
 * another program than its caller's, whose code the call's function id doesn't name (§14).
 */
export type ContextCallEnd =
  | InvocationEnd
  | { readonly kind: 'otherProgram'; readonly instance: string };
