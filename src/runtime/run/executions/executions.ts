/**
 * Async calls (ir-first design, decision 3): each runs on its frame record as an execution of its
 * own, started at once. It runs until it parks or returns, and its caller gets its future, which
 * its return settles.
 *
 * - **Parking.** A wait decided readies the execution to resume with its decision (ready-queue.ts).
 * - **Stopping** (§16): an execution whose future is disposed resumes with `STOP`, which sends it
 *   to its stop landing, letting go of what its frame holds; one running stops at the next `park`
 *   it reaches.
 * - **Commits** are each await's (§15.2): an execution parking marks the instance's segment as one
 *   to commit, and the one parking last names the await a failed commit panics at.
 * - **The call rule** (foundation/language/call-rule.ts): an instance starts async code of its own
 *   kind alone. The IR's function types carry no mark, so only the run sees which kind a call
 *   starts; a start of the other kind is a lowering bug.
 */

import {
  frameOf,
  ownedParametersOf,
  type RunTables,
} from '../../../definition/tables/run-tables.ts';
import type { Value } from '../../../definition/values/values.ts';
import { mayCall } from '../../../foundation/language/call-rule.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { Lifetimes } from '../holders/lifetimes/index.ts';
import type { Instance } from '../instances/instances.ts';
import { Execution, type Frame } from '../objects/execution.ts';
import type { Future } from '../objects/future.ts';
import type { TransientScope } from '../objects/transient-scope.ts';
import type { ReadyQueue } from './ready-queue.ts';

/** Whether `thrown` can key a weak map. */
const isObject = (thrown: unknown): thrown is object =>
  (typeof thrown === 'object' || typeof thrown === 'function') && thrown !== null;

/** What a parked frame's resumable function returns. */
export const PARKED = Symbol('parked');
/** What a stopped frame's resumable function returns. */
export const STOPPED = Symbol('stopped');
/** The decision a stopped frame resumes with, which sends it to its stop landing. */
export const STOP = Symbol('stop');

/** What executions need of their run. */
interface ExecutionSeams {
  readonly tables: RunTables;
  readonly instance: Instance;
  readonly lifetimes: Lifetimes;
  readonly queue: ReadyQueue;
  /** The compiled entries, by function index. */
  readonly entry: (index: number) => (frame: Frame) => unknown;
  readonly newId: () => number;
  readonly settle: (future: Future, value: Value) => void;
  /** The transients' scope of an execution starting now, holding the cells visible here (§7.1). */
  readonly startedTransients: () => TransientScope;
  /** What `run` gives; a panic in a durable instance ends the instance, and gives nothing. */
  readonly guarded: <Result>(run: () => Result) => Result | undefined;
}

export class Executions {
  readonly #seams: ExecutionSeams;
  /** The executions started and not yet ended. */
  readonly #live = new Set<Execution>();
  /** The calls running now, outermost first: each started or resumed within the one before. */
  readonly #running: Execution[] = [];
  /**
   * The outermost call each panic escaped, unwinding every call (a live run's, which its host
   * catches): what awaited it is read once the stack is gone (`awaitChain`).
   */
  readonly #escaped = new WeakMap<object, Execution>();
  /** Whether an execution parked since the instance last committed: each await commits (§15.2). */
  parkedSinceCommit: boolean;
  /** The execution that parked last, whose await a commit that fails names. */
  lastParked: Execution | undefined;

  constructor(seams: ExecutionSeams) {
    this.#seams = seams;
    this.parkedSinceCommit = false;
  }

  /** The execution whose code runs now, as simple code nested in it reads its call (§16). */
  readonly current = (): Execution | undefined => this.#running.at(-1);

  /**
   * The frames awaiting the outermost call `unwinding` escaped, a panic past every call, else the
   * outermost one running now (§12): see `awaitersOf`.
   */
  awaitChain(unwinding?: unknown): readonly Frame[] {
    const escaped = isObject(unwinding) ? this.#escaped.get(unwinding) : undefined;
    const outermost = escaped ?? this.#running[0];
    return outermost === undefined ? [] : this.awaitersOf(outermost);
  }

  /**
   * The frames awaiting `awaited`, innermost first (§12): the call parked on its future, then the
   * one parked on that call's, through one whose future nothing awaits (a `start`ed call). Read at
   * trace time alone, from what each parked call holds for its wait (`awaiting`), which a snapshot
   * keeps, so a segment run again reads the same chain; a caller link written on every async call
   * was rejected as a cost on its hot path (tracker F35).
   */
  awaitersOf(awaited: Execution): readonly Frame[] {
    const chain: Execution[] = [];
    // Calls awaiting each other's futures wait forever, but their chain ends where it comes back.
    for (
      let awaiter = this.#awaiterOf(awaited);
      awaiter !== undefined && !chain.includes(awaiter);
      awaiter = this.#awaiterOf(awaiter)
    ) {
      chain.push(awaiter);
    }
    return chain.map(({ frame }) => frame);
  }

  /** The parked call awaiting `awaited`'s future, the oldest where several do. */
  #awaiterOf(awaited: Execution): Execution | undefined {
    const future = awaited.future as unknown as Value;
    let oldest: Execution | undefined;
    for (const execution of this.#live) {
      if (
        execution.parked &&
        execution.awaiting.includes(future) &&
        (oldest === undefined || execution.object < oldest.object)
      ) {
        oldest = execution;
      }
    }
    return oldest;
  }

  /**
   * Starts async entry `index` with `passed`: runs it until it parks or returns; its future. Its
   * frame outlives the caller's step, so it holds what it was given for a parameter it borrows, and
   * the transients' cells visible here, until it ends; a parameter it owns, its call handed over
   * (definition/tables/functions.ts `ownsParameters`), its frame's register holds.
   */
  start(index: number, passed: readonly Value[], closure: Value | undefined): Future {
    const { tables, instance, lifetimes, newId, startedTransients } = this.#seams;
    const entry = frameOf(tables, index) ?? unreachable(`Entry ${String(index)} has no frame.`);
    if (!mayCall(instance.kind, entry.mode)) {
      unreachable(
        `A ${instance.kind} instance starts ${entry.mode} code, which the call rule refuses.`,
      );
    }
    const execution = new Execution(newId(), newId(), instance);
    const owns = ownedParametersOf(tables, index);
    execution.given = [
      ...passed.map((value, at) => (owns.includes(at) ? null : value)),
      closure ?? null,
    ];
    for (const value of execution.given) {
      lifetimes.hold(value);
    }
    execution.transients = startedTransients();
    this.#live.add(execution);
    const registers: (Value | undefined)[] = Array.from({ length: entry.registers.length });
    passed.forEach((value, at) => {
      registers[at] = value;
    });
    const captures = (closure as { readonly captures?: readonly Value[] } | undefined)?.captures;
    captures?.forEach((value, at) => {
      registers[entry.parameters.length + at] = value;
    });
    execution.frame = {
      function: index,
      parkedAt: undefined,
      registers,
      closure,
      decision: undefined,
      execution,
      stopping: false,
    };
    const { future } = execution;
    lifetimes.hold(future as unknown as Value);
    this.resume(execution, undefined);
    return future;
  }

  /** Runs `execution` from where it parked, with `decision`, until it parks or ends. */
  resume(execution: Execution, decision: unknown): void {
    const { instance, lifetimes, entry, guarded, settle } = this.#seams;
    if (execution.ended || instance.end !== undefined) {
      return;
    }
    this.#running.push(execution);
    const { frame } = execution;
    frame.decision = decision as Value;
    execution.parked = false;
    try {
      const result = guarded(() => entry(frame.function)(frame));
      if (result === PARKED) {
        execution.parked = true;
        this.parkedSinceCommit = true;
        this.lastParked = execution;
        return;
      }
      execution.ended = true;
      this.#live.delete(execution);
      lifetimes.letGo(...execution.given, ...execution.transients.held());
      // A call stopping as it is disposed returns into no future (its `return` lets go of what it
      // gives with the rest).
      if (result !== STOPPED && result !== undefined) {
        settle(execution.future, result as Value);
      }
    } catch (error) {
      if (this.#running.length === 1 && isObject(error)) {
        this.#escaped.set(error, execution);
      }
      throw error;
    } finally {
      this.#running.pop();
    }
  }

  /**
   * What `run` gives, run as a call of its own: code the run calls outside every execution (a
   * readied callback, another instance's mock answered here) still has a call, which a wait it
   * makes names (`currentCall`), though it never parks; it has ended once `run` returns, so a
   * wait outliving it (an inbox's) keeps an ended call. Its panic ends an ista instance.
   */
  asCall<Result>(run: () => Result): Result | undefined {
    const { instance, newId, guarded } = this.#seams;
    const call = new Execution(newId(), newId(), instance);
    this.#running.push(call);
    try {
      return guarded(run);
    } finally {
      call.ended = true;
      this.#running.pop();
    }
  }

  /**
   * Readies `execution` to resume with `decision`, the position its wait was decided for; an ended
   * call, stopped while what it waited on lives on into the round after, resumes no more.
   */
  unpark(execution: Execution, decision: Value): void {
    if (execution.ended) {
      return;
    }
    this.#seams.queue.resume(execution, decision);
  }

  /**
   * Stops `execution`, whose future was disposed (§16). Stopped where it waits, what its frame held
   * loses its holder with the rest of its disposal, in the round after.
   */
  stop(execution: Execution): void {
    if (execution.ended) {
      return;
    }
    execution.frame.stopping = true;
    if (execution.parked) {
      this.#seams.queue.unready(execution);
      this.resume(execution, STOP);
    }
  }

  /**
   * Stops every call still suspended, newest first, as the run finishes: those its context
   * constants left, holding each other, and any a cleanup starts. A finished run keeps no call,
   * but for a cleanup's panic, which ends the instance where it stands (§12).
   */
  stopAll(): void {
    const { instance } = this.#seams;
    for (let newest = this.#newest(); newest !== undefined; newest = this.#newest()) {
      this.stop(newest);
      if (instance.end !== undefined) {
        return;
      }
      if (!newest.ended) {
        unreachable('A call stopped as its run finishes kept running: only a parked one is left.');
      }
    }
  }

  /** The live execution started last. */
  #newest(): Execution | undefined {
    let newest: Execution | undefined;
    for (const execution of this.#live) {
      if (newest === undefined || execution.object > newest.object) {
        newest = execution;
      }
    }
    return newest;
  }

  /** The executions started and not yet ended, as a snapshot keeps them. */
  get live(): readonly Execution[] {
    return [...this.#live];
  }

  /** Keeps going the executions a snapshot read back kept. */
  restore(live: readonly Execution[]): void {
    for (const execution of live) {
      this.#live.add(execution);
    }
  }
}
