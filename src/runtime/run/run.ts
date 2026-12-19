/**
 * The one run (ir-first design, decision 2): one instance's program, its objects and the loop
 * driving its executions, with what compiled code calls (codegen/emit.ts `helpers`).
 *
 * - **Parts.** The run composes what it owns: holders (holders/lifetimes/index.ts), places
 *   (compiled/places.ts), value builders, transients, async calls (executions/executions.ts), the
 *   ready queue, timers, arrivals from outside, calls into the instance (instances/invocations.ts),
 *   watches on other instances' ends, weak references, host values (holders/resources.ts) and
 *   rebindable function slots (instances/slots.ts). Compiled code takes its helpers from the part
 *   owning them.
 * - **Calls.** A simple entry is a JavaScript function; an async one runs as an execution of its
 *   own, its caller getting its future.
 * - **The loop.** `drain` runs the ready queue empty, one item at a time in the order readied (§15.1);
 *   `takeArrivals` runs what arrived from outside, a turn at a time, each also told to the world as
 *   an input a segment run again applies again (§14).
 * - **Natives** are bound per extern when the program loads (externs.ts).
 * - **Fuel** (executions/fuel.ts) is the run's, refilled by the world at each step it drives.
 */

import type { ExternSignature, SharedSignature } from '../../definition/tables/extern-signature.ts';
import type { InstanceReference } from '../../definition/tables/instance-reference.ts';
import { ownedParametersOf, type RunTables } from '../../definition/tables/run-tables.ts';
import { disposeOf } from '../../definition/tables/type-facts.ts';
import { type RuntimeValues, valueSemanticsOf } from '../../definition/values/equality.ts';
import type { Value } from '../../definition/values/values.ts';
import { stackSite } from '../natives/panic.ts';
import type { HostFilling } from '../natives/run-capabilities.ts';
import { drawOf } from '../random-draws.ts';
import { ClosureCalls } from './compiled/closure-calls.ts';
import { calledTaking } from './compiled/handed-arguments.ts';
import { Instances } from './compiled/instances.ts';
import type { CompiledProgram } from './compiled/instantiation.ts';
import { Places } from './compiled/places.ts';
import { calledPrimitives, unreachableHere } from './compiled/primitives.ts';
import { Traces } from './compiled/traces.ts';
import { ValueBuilders } from './compiled/value-builders.ts';
import { Executions, PARKED, STOP, STOPPED } from './executions/executions.ts';
import { Fuel } from './executions/fuel.ts';
import { PanicGuard } from './executions/panic-guard.ts';
import { type PersistedReady, type Ready, ReadyQueue } from './executions/ready-queue.ts';
import { Settler, type Settling } from './executions/settling.ts';
import { type Timer, Timers } from './executions/timers.ts';
import { Transients } from './executions/transients.ts';
import { bindNatives, boundPerInstance, type RunSeams, type SignatureTypeOf } from './externs.ts';
import { disposerOf } from './holders/disposal.ts';
import { type Disposer, Lifetimes } from './holders/lifetimes/index.ts';
import { Resources } from './holders/resources.ts';
import { WeakReferences } from './holders/weak-references.ts';
import { type Arrival, Arrivals } from './instances/arrivals.ts';
import { EndWatches, type PendingWatch } from './instances/end-watches.ts';
import { HeldCalls } from './instances/held-calls/followers.ts';
import type { Instance } from './instances/instances.ts';
import { type Invocation, Invocations, type RunningInvocation } from './instances/invocations.ts';
import { type Binding, NOT_REBOUND, Slots } from './instances/slots.ts';
import type { World } from './instances/world.ts';
import type { Execution, Frame } from './objects/execution.ts';
import { Future, watchFuture } from './objects/future.ts';
import type { WeakReference } from './objects/weak-reference.ts';

type Entry = (...parameters: never[]) => unknown;

/** What a run keeps beside its objects, as a snapshot writes it. */
interface PersistedRun {
  readonly serial: number;
  readonly live: readonly Execution[];
  readonly timers: readonly Timer[];
  readonly watches: readonly PendingWatch[];
  readonly invocations: readonly RunningInvocation[];
  readonly ready: readonly PersistedReady[];
  readonly bindings: readonly Binding[];
}

export class Run {
  readonly tables: RunTables;
  /** The closures instances run as, which compiled code and the tables' instance references name. */
  readonly instances: Instances;
  /** The instance this run is: every execution of it is the instance's. */
  readonly instance: Instance;
  /** The instances beside it, which it reaches only through the world. */
  readonly world: World;
  /** The secret seed of the instance's random source (§19.2 `random`), which its snapshot keeps. */
  readonly seed: Uint8Array;
  /** `==` and maps over the program's values (§19.3, §10.2). */
  readonly values: RuntimeValues;
  readonly lifetimes: Lifetimes;
  readonly places: Places;
  readonly builders: ValueBuilders;
  readonly transients = new Transients(this);
  /** What the step running now may still spend (§14, *Budgets*), which compiled code counts down. */
  readonly fuel: Fuel;
  readonly queue = new ReadyQueue();
  readonly timers = new Timers();
  readonly arrivals = new Arrivals();
  readonly weakReferences = new WeakReferences();
  readonly resources = new Resources();
  readonly invocations: Invocations;
  /** The calls of functions other instances hold that its futures follow (held-calls/). */
  readonly heldCalls = new HeldCalls();
  readonly endWatches: EndWatches;
  readonly executions: Executions;
  readonly slots: Slots;
  readonly traces: Traces;
  /** The calls compiled code makes through a function value of a few arguments. */
  readonly closureCalls: ClosureCalls;
  /** The primitive operations compiled code calls rather than writes inline. */
  readonly primitives = calledPrimitives;
  /** The markers compiled code compares a frame's result and decision with. */
  readonly signals = { parked: PARKED, stopped: STOPPED, stop: STOP, notRebound: NOT_REBOUND };
  /**
   * Told of each turn the run takes as an input its world can apply again, to a run of the same
   * instance read back from a snapshot (a segment run again, §14).
   */
  onArrivalTaken: ((input: (run: Run) => void) => void) | undefined;
  /** The compiled entries, by function index, once its program is instantiated over it. */
  readonly entries: readonly Entry[];
  /**
   * For each entry, how many parameters it takes where it is a plain function, which a call passing
   * exactly that many runs at once; else -1.
   */
  readonly directArities: readonly number[];
  readonly #natives: (index: number, signature: ExternSignature) => Entry;
  readonly #settler: Settler;
  readonly #guard: PanicGuard;
  #objects = 0;

  constructor(tables: RunTables, program: CompiledProgram, seams: RunSeams) {
    this.tables = tables;
    this.instance = seams.instance;
    this.world = seams.world;
    this.seed = seams.seed;
    this.fuel = new Fuel(seams.fuel);
    this.slots = new Slots(this);
    const { spend } = this.fuel;
    this.values = valueSemanticsOf(tables.functions).charging(spend);
    this.lifetimes = new Lifetimes(this.#disposer(), this.values, spend, seams.holderTestMode);
    this.instances = new Instances(this.lifetimes.pin);
    this.places = new Places(this.lifetimes, this.values);
    this.builders = new ValueBuilders(this.lifetimes, this.values, tables.types, this.newId);
    this.#settler = new Settler(
      (callback, value) => this.callValue(callback, [value]),
      this.lifetimes,
    );
    this.invocations = new Invocations(this.instance, this.lifetimes);
    this.endWatches = new EndWatches({
      ask: ({ future, instance }) => this.world.watchEnd(this, instance, future),
      settle: (future, value) => this.settleArrived(future, value),
      newId: this.newId,
    });
    this.executions = new Executions({
      tables,
      instance: this.instance,
      lifetimes: this.lifetimes,
      queue: this.queue,
      entry: (index) => this.entries[index] as (frame: Frame) => unknown,
      newId: () => this.newId(),
      settle: (future, value) => this.settle(future, value),
      startedTransients: () => this.transients.started(),
      guarded: (run) => this.#guard.guarded(run),
    });
    this.#natives = bindNatives(this, seams);
    this.closureCalls = new ClosureCalls(this);
    const { site, entries, arities } = program.instantiate(this);
    this.entries = entries;
    this.directArities = arities;
    this.traces = new Traces(
      { tables, debug: program.debug },
      (unwinding) => this.executions.awaitChain(unwinding),
      site,
    );
    this.#guard = new PanicGuard(this.instance, this.traces, () => this.lifetimes.passesPanics);
  }

  /** What disposing this run's objects does, over what it needs of the run (holders/disposal.ts). */
  #disposer(): Disposer {
    return disposerOf({
      weakReferences: this.weakReferences,
      resources: this.resources,
      disposeOf: (type) => {
        const dispose = disposeOf(this.tables.types, type);
        return dispose === undefined ? undefined : this.instances.of(dispose);
      },
      passesPanics: () => this.lifetimes.passesPanics,
      callApart: (closure, args) =>
        this.lifetimes.apart(() => this.lifetimes.letGo(this.callValue(closure, args) as Value)),
      letGo: (...values) => this.lifetimes.letGo(...values),
      stop: (execution) => this.executions.stop(execution),
      settle: (future, value) => this.settle(future, value),
    });
  }

  // What compiled code calls besides its parts' helpers.

  readonly equal = (first: Value, second: Value): boolean => this.values.equal(first, second);

  /** A new object's identity: newer objects have greater ones. */
  readonly newId = (): number => {
    this.#objects += 1;
    return this.#objects;
  };

  /** The instance's value of the context constant `name`, once made (§7.1). */
  readonly contextConstant = (name: string): Value | undefined =>
    this.instance.contextConstants.read(name);

  readonly makeContextConstant = (name: string, value: Value): void => {
    this.lifetimes.hold(value);
    this.instance.contextConstants.made(name, value);
  };

  /** Calls `instance` with `passed`: a table's instance is called as its closure is. */
  callInstance(instance: InstanceReference, passed: readonly Value[]): unknown {
    return this.callValue(this.instances.of(instance), passed);
  }

  /**
   * Calls the function value `callee` with `passed`, as its entry is called, handing over those at
   * `handed` (compiled/handed-arguments.ts).
   */
  readonly callValue = (
    callee: Value,
    passed: readonly Value[],
    handed: readonly number[] = [],
  ): unknown => {
    const owns = ownedParametersOf(this.tables, (callee as { readonly function: number }).function);
    return calledTaking(this.lifetimes, { passed, handed, owns }, () =>
      this.closureCalls.called(callee, passed),
    );
  };

  /** Starts async entry `index`, as compiled code's call of it does. */
  readonly start = (index: number, passed: readonly Value[], closure: Value | undefined): Future =>
    this.executions.start(index, passed, closure);

  readonly unreachableHere = unreachableHere;

  /** The native bound to extern `index`, of `signature`. */
  native(index: number, signature: ExternSignature): Entry {
    return this.#natives(index, signature);
  }

  /** The native bound to extern `index`, shared by instances: per instance (externs.ts). */
  sharedNative(index: number, signature: SharedSignature, typeOf: SignatureTypeOf): Entry {
    return boundPerInstance((completed) => this.#natives(index, completed), signature, typeOf);
  }

  /** The instance's next random draw (§19.2 `random`): a segment run again draws the same ones (§14). */
  draw(): Uint8Array {
    return drawOf(this.seed, this.instance.nextInSequence());
  }

  // Futures.

  /** Settles `future` with `value`, which it holds. */
  settle(future: Future, value: Value): void {
    this.settleTogether([[future, value]]);
  }

  /**
   * Settles `future` with `value`, which arrived from outside the run (an answer, an end, a host's
   * filling): the one place a value crossing in is held, the future adopting it.
   */
  settleArrived(future: Future, value: Value): void {
    this.settle(future, this.lifetimes.adopt(value));
  }

  /** Settles futures together as one event, calling what waits on them in its order (§15.2). */
  settleTogether(settling: Settling): void {
    this.#settler.settleTogether(settling);
  }

  /** A future settling at `at`, in milliseconds since the Unix epoch (`time.at`). */
  timer(at: bigint): Future {
    const future = new Future(this.newId());
    this.timers.add({ at, future });
    return future;
  }

  /** Settles every timer due at `now` or before, the earliest instant's together first. */
  fireDue(now: bigint): void {
    for (let at = this.timers.next(); at !== undefined && at <= now; at = this.timers.next()) {
      this.settleTogether(this.timers.takeDue(at).map((future) => [future, null]));
      this.drain();
    }
  }

  /** How a host fills `future`, the pending future of the extern being called here (§17.2). */
  filling(future: Future): HostFilling {
    return this.arrivals.filling(this, future, stackSite("the host extern's call"));
  }

  /** The future `weak`'s `disposed()` gives (§16): settled once its referent is disposed. */
  disposedOf(weak: WeakReference): Future {
    weak.whenDisposed = watchFuture(weak.whenDisposed, () => new Future(this.newId()));
    if (weak.target === undefined && !weak.whenDisposed.settled) {
      this.settle(weak.whenDisposed, null);
    }
    return weak.whenDisposed;
  }

  // The loop.

  /** Whether nothing is ready to run in it, nor has anything arrived. */
  get idle(): boolean {
    return this.queue.empty && this.arrivals.empty;
  }

  /**
   * Readies `invocation` of `closure` with `passed` in this run's instance; the root one, an
   * instance's spawned call, ends its instance.
   */
  invoke(closure: Value, passed: readonly Value[], invocation: Invocation): void {
    this.queue.invoke(closure, passed, invocation);
  }

  /**
   * Runs what arrived from outside the run, one turn at a time, each draining what it readied;
   * whether there was any.
   */
  takeArrivals(done: () => boolean = () => false, untilParked = false): boolean {
    let took = false;
    for (let next = this.arrivals.next(); next !== undefined; next = this.arrivals.next()) {
      const arrival = next;
      took = true;
      this.onArrivalTaken?.((run) => run.#land({ ...arrival, object: undefined }));
      this.#land(arrival);
      this.drain(done, untilParked);
      if (this.#stopsDraining(done, untilParked)) {
        break;
      }
    }
    return took;
  }

  /** Runs `arrival` here on its object; on nothing when the run made its object again. */
  #land(arrival: Arrival): void {
    const object = this.arrivals.objectOf(arrival);
    if (object !== undefined) {
      arrival.turn(this, object);
    }
  }

  /** Runs the ready queue until it is empty or `done` says the run is done; whether it ran any. */
  drain(done: () => boolean = () => false, untilParked = false): boolean {
    let ran = false;
    for (
      let next = this.#nextToRun(done, untilParked);
      next !== undefined;
      next = this.#nextToRun(done, untilParked)
    ) {
      ran = true;
      if (next.kind === 'resume') {
        this.executions.resume(next.execution, next.decision);
      } else if (next.kind === 'invoke') {
        this.#invoked(next);
      } else {
        const { closure, arguments: passed } = next;
        const result = this.executions.asCall(() => this.callValue(closure, passed)) as Value;
        this.lifetimes.letGo(result, closure, ...passed);
      }
    }
    this.heldCalls.tellWaits(this);
    return ran;
  }

  #stopsDraining(done: () => boolean, untilParked: boolean): boolean {
    return done() || (untilParked && this.executions.parkedSinceCommit);
  }

  /** What runs next unless done; once a call parked, `untilParked`, only a waiting invocation. */
  #nextToRun(done: () => boolean, untilParked: boolean): Ready | undefined {
    if (done()) {
      return undefined;
    }
    const parked = untilParked && this.executions.parkedSinceCommit;
    return parked ? this.queue.nextInvocation() : this.queue.next();
  }

  /**
   * Finishes the run once its outcome is encoded (§16): what is readied never runs, and what it was
   * to be called with, `held`, the outcome's holder, and the calls into the instance still running
   * are let go of, all together, newest first, each call nothing else holds stopping as it goes.
   * Its context constants go next (context-constants.ts), each disposing what it held, the calls it
   * holds stopping, before the next goes; last, the calls still suspended (`Executions.stopAll`).
   */
  finish(held: readonly Value[]): void {
    const readied = this.queue.dropped();
    const running = this.invocations.takeRunning();
    this.lifetimes.apart(() => this.lifetimes.letGo(...held, ...readied, ...running));
    this.instance.contextConstants.release((value) => this.lifetimes.letGo(value));
    this.lifetimes.apart(() => this.executions.stopAll());
  }

  /** Runs an invocation readied by `invoke`, its instance's panic ending it. */
  #invoked({ closure, arguments: passed, invocation }: Extract<Ready, { kind: 'invoke' }>): void {
    const { instance } = this;
    const ended = instance.endTold();
    if (ended !== undefined) {
      invocation.answer(ended);
      return;
    }
    this.invocations.waitOnEnd(invocation);
    // Run as a call of its own, as a readied callback is: a plain function's waits (an inbox's
    // `select`) name the call they stand in (`currentCall`), and none runs outside it.
    const given = this.executions.asCall(() => this.slots.started(closure, passed));
    if (given instanceof Future) {
      this.invocations.attach(given, invocation);
    } else if (instance.end === undefined) {
      // A plain function's call gives its value at once (§17.1); a panicked one gives none.
      this.invocations.answer(invocation, given as Value);
    }
  }

  // Snapshots.

  /** What a snapshot of this run's instance keeps besides what its objects hold (snapshot/). */
  persisted(): PersistedRun {
    return {
      serial: this.#objects,
      live: this.executions.live,
      timers: this.timers.persisted(),
      watches: this.endWatches.persisted(),
      invocations: this.invocations.persisted(),
      ready: this.queue.persisted(),
      bindings: this.slots.bindings,
    };
  }

  /**
   * Resumes keeping what a snapshot read back kept (host/instances/snapshot/restore.ts): its
   * objects already made, each holder counted again; its watches pending, not yet asked of the
   * world (`EndWatches.askAgain`).
   */
  restored(state: PersistedRun): void {
    this.#objects = state.serial;
    this.executions.restore(state.live);
    this.timers.restore(state.timers);
    this.endWatches.restore(state.watches);
    for (const { future, invocation } of state.invocations) {
      invocation.readBack?.(this, future);
      this.invocations.attach(future, invocation);
    }
    this.queue.restore(state.ready);
    this.slots.restored(state.bindings);
  }
}
