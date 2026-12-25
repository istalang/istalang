/**
 * The world of a host runtime (§14, §17.1): its live runs and its ista instances, each instance
 * resident in memory while it runs and committed to the store at the end of every segment, so a
 * runtime opened over the same store goes on where it committed.
 *
 * - **Segments.** An instance's segment starts with what wakes it (a call into it, its spawn, a due
 *   timer, another instance's end) and runs until it has nothing ready; then it commits. Its clock
 *   reads the time the segment started, and what it does to others (answering a call, ending, and
 *   the instances it spawned) and its log records leave it only at that commit (§14). Its fuel is
 *   whole as it starts, as a live run's is each time the world drives it (§14, *Budgets*).
 * - **Residents** are made new or read back from the store (instances/residents.ts), entered by
 *   spawns and calls (instances/calls-into.ts), and a panicked one is retried or terminated
 *   (instances/recovery.ts).
 * - **Commits** write the segment and let out what it did (instances/commits.ts).
 * - **Crossings.** What crosses between runs is copied, and arrives in the receiving run as a turn
 *   of its own, on the object it concerns (world.ts).
 * - **Order.** Residents run in the order their waiting turns arrived across every run, so what
 *   settles first runs first, whichever instance waits on it (§15.2).
 * - **Scope.** A world serves one host entry (entries/entry-worlds.ts). An activation's
 *   (entries/activation.ts) runs one instance and those it spawns there, and reads any other only
 *   for its end, which the host activates in its turn: so a host serializing its activations per
 *   instance has one runtime run each instance at a time. Any other world runs whatever it holds.
 * - **Host calls** are answered in `answers` as the instance commits them, in whichever world holds
 *   it as they end (instances/host-answers.ts); the instances whose end a commit made are `ended`.
 */

import { hexToBytes } from '@noble/hashes/utils.js';
import { copied } from '../../definition/values/replacing.ts';
import type { Value } from '../../definition/values/values.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { Answer, LogRecord, StartOptions } from '../instance-state.ts';
import type { Natives } from '../natives/index.ts';
import type { ContextCall } from '../natives/instance-capabilities.ts';
import type { RunSeams } from '../run/externs.ts';
import { Instance, instanceEnding } from '../run/instances/instances.ts';
import type { Spawning, TestingWorld, World } from '../run/instances/world.ts';
import type { Future } from '../run/objects/future.ts';
import { Run } from '../run/run.ts';
import type { HostBinding } from './binding.ts';
import { type HostExterns, withHost } from './boundary/host-natives.ts';
import { CallsInto } from './instances/calls-into.ts';
import { atCommit, commit } from './instances/commits.ts';
import { readBackCalls } from './instances/host-answers.ts';
import { type RecoverySeams, terminate } from './instances/recovery.ts';
import { firstArrived, type Resident } from './instances/resident.ts';
import { Residents } from './instances/residents.ts';
import { restore } from './instances/snapshot/restore.ts';
import { LiveRuns } from './live-runs/index.ts';
import { LiveSeeds } from './live-runs/live-seeds.ts';
import { OpenRuntimes } from './live-runs/open-runtimes.ts';
import type { KnownPrograms, ReadSnapshot } from './programs/known-programs.ts';
import type { WorldProgram } from './programs/program.ts';
import { apartWorld, settled } from './programs/translation/settle.ts';

/** How a world runs, beyond its binding. */
export interface WorldOptions {
  /** What a test's code asks of its world, when it runs a test (§18). */
  readonly testing?: TestingWorld;
  /**
   * The program the host runs here, which runs an instance whose own nothing can
   * (programs/known-programs.ts).
   */
  readonly running?: WorldProgram | undefined;
  /** The one instance it runs, with those it spawns: an activation's (entries/activation.ts). */
  readonly scope?: string;
  /** Where its live runs' seeds come from: its runtime's, counted across its worlds. */
  readonly liveSeeds?: LiveSeeds;
  /** The host's externs, written against JSON, which it binds its programs' to (§17.2). */
  readonly externs?: HostExterns | undefined;
}

export class DurableWorld implements World {
  readonly binding: HostBinding;
  readonly residents: Residents;
  readonly testing?: TestingWorld;
  /** The answers of the host's calls, as the instances they ran in committed them. */
  readonly answers: Answer[] = [];
  /** The instances whose end a commit of this world made, in order. */
  readonly ended: string[] = [];
  /** Work entering its instances: spawns, and calls into contexts. */
  readonly into: CallsInto;
  readonly #liveSeeds: LiveSeeds;
  /** The std's natives, with the host's externs bound to its extern declarations. */
  readonly #natives: Natives;
  readonly #live = new LiveRuns();
  readonly #programs: KnownPrograms;
  /** What committing and recovering an instance need of this world. */
  readonly recovery: RecoverySeams;
  readonly #runtimes = new OpenRuntimes();

  /** A world bound by `binding`, running its instances with `programs`, as `options` say. */
  constructor(
    binding: HostBinding,
    programs: KnownPrograms,
    { testing, scope, running, liveSeeds = new LiveSeeds(), externs = {} }: WorldOptions = {},
  ) {
    this.binding = binding;
    this.#natives = withHost(binding.natives, externs);
    this.#programs = programs;
    this.#liveSeeds = liveSeeds;
    const began = ({ name, program }: Resident) => this.#runtimes.began(name, program.hash);
    this.residents = new Residents(
      {
        store: binding.store,
        read: (snapshot) => this.#whole(programs.read(snapshot, running)),
        readEnd: (snapshot) => this.#whole(programs.readEnd(snapshot, running)),
        logged: (logs) => {
          if (logs.length > 0) {
            binding.reports?.logs(logs);
          }
        },
        committedRun: (each) => this.#committedRun(each),
        began,
      },
      scope,
    );
    this.into = new CallsInto({
      residents: this.residents,
      binding,
      programOf: (run) => this.#programOf(run),
      residentOfRun: (run) => this.#residentOfRun(run),
      heard: this.#heard,
    });
    if (testing !== undefined) {
      this.testing = testing;
    }
    this.recovery = {
      commits: {
        store: binding.store,
        reports: binding.reports,
        snapshotBytes: binding.budget?.snapshotBytes,
        committedRun: (resident, replacing) => this.#committedRun(resident, replacing),
      },
      now: () => binding.clock.now(),
      began,
    };
  }

  readonly #heard = (answer: Answer): void => {
    this.answers.push(answer);
  };

  /** A live run of `program`, named `name`, which a host's start drives (§17.3). */
  liveRun(
    program: WorldProgram,
    name: string,
    log: (record: LogRecord) => void,
    options: StartOptions = {},
  ): Run {
    const { clock, seed } = this.binding;
    const instance = new Instance(name, false);
    const run = this.#run(program, {
      instance,
      clock,
      seed: this.#liveSeeds.next(seed, name),
      log,
    });
    this.#live.began(run, { program, options });
    return run;
  }

  /** Lets go of a live run that ended. */
  endLive(run: Run): void {
    this.#live.ended(run);
  }

  readonly spawn = (parent: Run, closure: Value, spawning: Spawning): string =>
    this.into.spawn(parent, closure, spawning);

  readonly call = (caller: Run, { key, call, maker }: ContextCall, future: Future): void => {
    let heard = maker === 'program';
    // A call let go of unanswered hears no panic, which is then the host's to hear (§17.3).
    future.cancels.push(() => {
      heard = false;
    });
    const into = { closure: call, passed: [], hears: () => heard };
    // Only a live run calls into a context, the call rule keeping ista code from its natives
    // (proposal 8, Rule 2), which it makes with the run's program and options (§17.1, §18).
    const calling = this.#live.of(caller) ?? unreachable('A context call of no live run.');
    const withdraw = this.into.invoke(calling, key, into, (end) =>
      caller.arrivals.arrive(future, (run, answered) =>
        run.settleArrived(answered, instanceEnding(end)),
      ),
    );
    // A job loop's call stops with its loop, so no instance keeps waiting on a loop gone (§14);
    // the program's own calls go on, though let go of (§17.1).
    if (maker === 'jobs') {
      future.cancels.push(withdraw);
    }
  };

  readonly runOf = (name: string): Run | undefined => this.residents.get(name)?.run;

  readonly whenCommitted = (run: Run, effect: () => void): void => {
    const resident = this.#residentOfRun(run);
    if (resident === undefined) {
      effect();
    } else {
      resident.effects.push(effect);
    }
  };

  readonly callIn = (holder: string, call: (run: Run) => void): void => {
    this.residents.get(holder)?.feed(call, this.binding.clock.now());
  };

  readonly watchEnd = (watcher: Run, name: string, future: Future): void => {
    this.residents.watch(name, (end) => {
      const crossed = end.kind === 'finished' ? { ...end, outcome: copied(end.outcome) } : end;
      watcher.arrivals.arrive(future, (run, watching) => run.endWatches.told(watching, crossed));
    });
  };

  readonly open = (
    opener: Run,
    opened: Future,
    made: (run: Run, runtime: number) => Value,
  ): void => {
    const program = this.#programOf(opener).hash;
    this.#runtimes.open(program, () => this.#resume(), { opener, opened, made });
  };

  readonly close = (runtime: number): void => this.#runtimes.close(runtime);

  /** Opens a runtime serving the jobs of `program`'s instances here, with no live code waiting on it. */
  openServing(program: WorldProgram): number {
    return this.#runtimes.serving(program.hash, () => this.#resume());
  }

  readonly served = (waiter: Run, runtime: number, known: number, future: Future): void =>
    this.#runtimes.served(waiter, { runtime, known, future });

  /**
   * Has the work persisted in the store begin, as the first runtime opens
   * (live-runs/open-runtimes.ts): every instance running already, and every one the store keeps
   * that hasn't ended, read back; a scoped world's own alone.
   */
  #resume(): void {
    for (const resident of this.residents.values()) {
      if (!resident.ended && this.residents.runs(resident)) {
        this.#runtimes.began(resident.name, resident.program.hash);
      }
    }
    if (this.residents.scoped) {
      return;
    }
    for (const name of this.binding.store.instances()) {
      const snapshot = this.residents.has(name) ? undefined : this.residents.stored(name);
      if (snapshot?.status.kind === 'active') {
        this.residents.loaded(name, snapshot);
      }
    }
  }

  /** Every run, live ones first, then each running resident's in the order it was made. */
  get runs(): readonly Run[] {
    return [...this.#live.runs, ...this.residents.running().map(({ run }) => run)];
  }

  /**
   * Runs every run's arrivals and ready work until none has any or `done` says the host's run is
   * done, committing each resident whose segment ran, once it has nothing ready; then lets the
   * live runs that opened a runtime go on.
   */
  drain(done: () => boolean = () => false): void {
    for (let busy = true; busy && !done(); ) {
      busy = this.#live.drive(done);
      const unvisited = new Set(this.residents.running());
      for (let next = firstArrived(unvisited); next !== undefined; next = firstArrived(unvisited)) {
        unvisited.delete(next);
        busy = this.#advanced(next) || busy;
      }
      busy ||= this.#opened();
    }
  }

  /**
   * Lets the live runs that opened a runtime go on once the work it resumed ran what it had due
   * by now, a timer that came due while none was open included (§17.1); whether anything moved.
   */
  #opened(): boolean {
    if (!this.#runtimes.opening) {
      return false;
    }
    if (!this.#wokeDue(this.binding.clock.now())) {
      this.#runtimes.letOpenersGoOn();
    }
    return true;
  }

  /**
   * Whether the work persisted in the store runs: while a runtime is open over it (§17.1), and always
   * in a test's world, which drives its instances itself (§18), and an activation's.
   */
  get #storeWorkRuns(): boolean {
    return this.testing !== undefined || this.residents.scoped || this.#runtimes.anyOpen;
  }

  /** Starts a segment of each running resident with a timer due by `now`; whether any had one. */
  #wokeDue(now: bigint): boolean {
    let woke = false;
    for (const resident of this.residents.running()) {
      woke = resident.wake(now) || woke;
    }
    return woke;
  }

  /** The earliest timer any run waits on, a resident's only while the store's work runs. */
  nextTimer(): bigint | undefined {
    let earliest: bigint | undefined;
    const runs = this.#storeWorkRuns ? this.runs : this.#live.runs;
    for (const run of runs) {
      const next = run.timers.next();
      if (next !== undefined && (earliest === undefined || next < earliest)) {
        earliest = next;
      }
    }
    return earliest;
  }

  /**
   * Fires every run's due timers, a resident's as a segment of its own. The residents' go first and
   * run until `done` or nothing is ready, so what a context answers because of them reaches a live
   * run before its own timers due at the same instant decide what waited on both (§15.1).
   */
  fireDue(now: bigint, done: () => boolean = () => false): void {
    if (this.#storeWorkRuns) {
      this.#wokeDue(now);
    }
    this.drain(done);
    if (done()) {
      return;
    }
    this.#live.fireDue(now);
  }

  get awaitsHost(): boolean {
    return this.#live.runs.some((run) => run.arrivals.awaitsHost);
  }

  arrival(): Promise<void> {
    return Promise.race(this.#live.runs.map((run) => run.arrivals.arrival()));
  }

  /**
   * Runs `resident`'s segment until it has nothing ready or one of its calls parks, then commits it,
   * as every await commits (§15.1); whether it ran any.
   */
  #advanced(resident: Resident): boolean {
    const { run } = resident;
    if (!run.executions.parkedSinceCommit && resident.inputs.length === 0 && !run.idle) {
      resident.beginSegment(this.binding.clock.now());
      resident.inputs.push(() => undefined);
    }
    const took = run.takeArrivals(undefined, true);
    const ran = run.drain(undefined, true);
    if (resident.inputs.length > 0 && !took && !ran && atCommit(run)) {
      if (commit(resident, this.recovery.commits)) {
        this.ended.push(resident.name);
      }
      const { status } = resident;
      if (status.kind === 'panicked' && resident.terminatesOnPanic) {
        terminate(resident, { message: status.message, trace: status.trace }, this.recovery);
      }
      return true;
    }
    return took || ran;
  }

  /** `read`, its snapshot whole: what it left to code done (programs/translation/settle.ts). */
  #whole({ program, ...read }: ReadSnapshot) {
    const { snapshot } = read;
    const { clock } = this.binding;
    const now = clock.now();
    const logs: LogRecord[] = [];
    const made = {
      instance: new Instance(snapshot.instance, true, snapshot.lineage),
      clock: { now: () => now, until: clock.until },
      seed: hexToBytes(snapshot.seed),
      log: (record: LogRecord) => logs.push(record),
    };
    return { program, committed: settled(read, () => this.#run(program, made, apartWorld)), logs };
  }

  /**
   * A fresh run of `resident`, read back as it last committed if it did: of the program bound to
   * its Definition's hash, as an instance loaded from the store is, the calls running in it
   * answered as instances/host-answers.ts `readBackCalls` says, its instance ended as the
   * resident's status says, so a call into a context that panicked is told so in every run of it
   * (§17.1). One `replacing` a run of this world takes over what that run asked of it, still to
   * arrive, so it asks nothing twice; any other asks again.
   */
  #committedRun(resident: Resident, replacing?: Run): Run {
    const { committed } = resident;
    const run =
      committed === undefined
        ? this.#runOf(resident)
        : this.#runOf(resident, this.#programs.own(resident.program.hash));
    if (committed !== undefined) {
      restore(run, committed, readBackCalls(resident, committed, this.#heard));
    }
    const { end } = resident;
    if (end !== undefined) {
      run.instance.ended(end);
    }
    if (replacing === undefined) {
      run.endWatches.askAgain();
    } else {
      replacing.arrivals.succeededBy(run.arrivals);
      replacing.heldCalls.succeededBy(run, (id) => run.arrivals.readBack(id));
    }
    return run;
  }

  /** A fresh run of `resident` over `program`, its clock reading its segment's start, its logs kept. */
  #runOf(resident: Resident, program = resident.program): Run {
    const run = this.#run(program, {
      instance: new Instance(resident.name, true, resident.lineage),
      clock: { now: () => resident.startedAt, until: this.binding.clock.until },
      seed: resident.seed,
      log: (record) => resident.logs.push(record),
    });
    // What arrives is an input of the segment taking it, which a segment run again applies again.
    run.onArrivalTaken = (input) => resident.inputs.push(input);
    return run;
  }

  /** A run of `program`, as the instance, on the clock, seed and log `made` gives, of `world`. */
  #run(
    program: WorldProgram,
    made: Pick<RunSeams, 'instance' | 'clock' | 'seed' | 'log'>,
    world: World = this,
  ): Run {
    const seams = { ...made, natives: this.#natives, world, version: program.hash };
    return new Run(program.tables, program.code, {
      ...seams,
      holderTestMode: this.binding.holderTestMode,
      fuel: this.binding.budget?.fuel,
      refusing: this.binding.refusing,
    });
  }

  #residentOfRun(run: Run): Resident | undefined {
    return run.instance.durable ? this.residents.get(run.instance.name) : undefined;
  }

  #programOf(run: Run): WorldProgram {
    return (
      this.#residentOfRun(run)?.program ??
      this.#live.of(run)?.program ??
      unreachable(`The run of ${run.instance.name} belongs to no world.`)
    );
  }
}
