/**
 * A host's loop, `istalang/host` (§17.3): what every host of built programs does around the
 * runtime, which runs one instance when asked and nothing in between. It activates instances one
 * at a time each, wakes each when its timer is due or an instance it awaits has ended, and tells
 * of the ones only an operator moves on.
 *
 * - **Over the runtime's own seams** (runtime/host/binding.ts): the store and the clock come in,
 *   and it reaches no Node built-in, so a browser runs it as a process does.
 * - **An instance runs the program that began it** while that one is deployed, a new one the
 *   newest unless its call names another, so several builds, or several apps, share one host.
 * - **Turns are in memory:** one host per store. Several processes over one store need a lock of
 *   the store's instead (website how-to/own-store).
 * - **A wake that fails** (the store unreachable, an extern throwing) saves nothing and is tried
 *   again later; a call that fails rejects for its caller, who repeats it.
 * - **An instance nothing here can read** (its build removed and no other standing for it, or a
 *   row that is no snapshot of this version) is told of and left alone, so it never keeps the others from running.
 * - Rejected: timers kept in the store, so a restart needed none planned again. Every wake is read
 *   off a committed state, which a store already keeps, and a second copy could disagree with it.
 */

import type { EncodedDefinition } from '../definition/definition.ts';
import { FormatError } from '../definition/formats/format.ts';
import { type Clock, realTime } from '../runtime/clock.ts';
import type { HostBinding } from '../runtime/host/binding.ts';
import type { HostExterns } from '../runtime/host/boundary/host-natives.ts';
import type { Activation, HostContextCall } from '../runtime/host/entries/activation.ts';
import type { DeployedProgram } from '../runtime/host/entries/programs.ts';
import { createRuntime, type Runtime } from '../runtime/host/index.ts';
import type { WorldProgram } from '../runtime/host/programs/program.ts';
import type { Answer, Inspection, InstanceState, LogRecord } from '../runtime/instance-state.ts';
import { freshSeed } from '../runtime/random-draws.ts';
import { Refusal } from '../runtime/refusal.ts';
import { stdNatives } from '../stdlib/natives.ts';
import { turns } from './turns.ts';
import { type Wakes, wakes } from './wakes.ts';

type Panic = Extract<InstanceState, { kind: 'panicked' }>;

/** What a host hears of its instances; each is optional. */
export interface HostReport {
  /** The log records an activation committed. */
  readonly logs?: (records: readonly LogRecord[]) => void;
  /** `instance` panicked, and stays frozen until it is retried or ended. */
  readonly frozen?: (instance: string, panic: Panic) => void;
  /** A wake of `instance` failed, which is tried again (`retryAfter`). */
  readonly failed?: (instance: string, error: unknown) => void;
  /** The store holds `instance`, which no deployed program can read, for `reason` (`resume`). */
  readonly refused?: (instance: string, reason: Refusal | FormatError) => void;
}

/**
 * What a host is made of: the runtime's own binding (`HostBinding`), all of it but the store
 * optional (the std's natives, real time and a random seed without them), and what the loop adds.
 */
export interface HostOptions
  extends Pick<HostBinding, 'store'>,
    Partial<Pick<HostBinding, 'natives' | 'clock' | 'seed' | 'budget'>> {
  /** The programs it runs, built modules' or Definitions, the newest last. */
  readonly programs: readonly (EncodedDefinition | WorldProgram)[];
  /** The externs an activation on `program` binds, asked for at each one; none by default. */
  readonly externs?: HostExterns | ((program: DeployedProgram) => HostExterns);
  readonly report?: HostReport;
  /**
   * Which instances take turns together, by a name for their group: each alone by default. A host
   * whose externs share state across instances names one group for them.
   */
  readonly turnOf?: (instance: string) => string;
  /** Whether another host runs `instance`, so nothing here wakes it; none by default. */
  readonly elsewhere?: (instance: string) => boolean;
  /**
   * Called in an instance's turn once an activation of it on `program` committed, before the turn
   * passes on.
   */
  readonly ran?: (instance: string, activation: Activation, program: DeployedProgram) => void;
  /**
   * How long after a failed wake it is tried again, in milliseconds: a minute by default, or
   * never, for a host that hears of the failure and plans the wake itself.
   */
  readonly retryAfter?: bigint | 'never';
}

/** An instance only an operator moves on: frozen by a panic, or refused by the deployed programs. */
export type Stuck = { readonly name: string } & (
  | (Inspection & { readonly state: Panic })
  | { readonly refused: string }
);

const A_MINUTE = 60_000n;

export class Host {
  /** The programs deployed, in the order given. */
  readonly programs: readonly DeployedProgram[];
  readonly #options: HostOptions;
  readonly #runtime: Runtime;
  readonly #clock: Clock;
  readonly #turns = turns();
  readonly #wakes: Wakes;

  constructor(options: HostOptions) {
    this.#options = options;
    this.#clock = options.clock ?? realTime;
    this.#runtime = createRuntime({
      natives: options.natives ?? stdNatives,
      clock: this.#clock,
      seed: options.seed ?? freshSeed(),
      store: options.store,
      ...(options.budget === undefined ? {} : { budget: options.budget }),
    });
    this.programs = options.programs.map((each) => this.#runtime.deploy(each));
    this.#wakes = wakes({
      clock: this.#clock,
      stateOf: (instance) =>
        this.#elsewhere(instance) ? undefined : this.#readable(instance)?.state,
      wake: (instance) => this.#wake(instance),
    });
  }

  /**
   * Activates `instance` in its turn, with `call` if given, on the program that began it, or on
   * `program` (the newest by default) for one the store doesn't hold; then plans what wakes it.
   */
  activate(
    instance: string,
    { call, program }: { readonly call?: HostContextCall; readonly program?: DeployedProgram } = {},
  ): Promise<Activation> {
    return this.#inTurn(instance, () => this.#activated(instance, call, program));
  }

  /** Starts the function `start` in a new instance, unless that instance is there already. */
  begin(instance: string, start: string, given: readonly unknown[] = []): Promise<void> {
    // Decided inside the turn: asked twice at once, the second finds what the first began.
    return this.#inTurn(instance, async () => {
      if (!this.has(instance)) {
        await this.#activated(instance, { id: 'begin', start, arguments: given, create: true });
      }
    });
  }

  /** Calls the function `start` in an instance; its answer, or none while it still runs. */
  async call(
    instance: string,
    start: string,
    given: readonly unknown[] = [],
  ): Promise<Answer | undefined> {
    const id = crypto.randomUUID();
    const { answers } = await this.activate(instance, { call: { id, start, arguments: given } });
    return answers.find(({ call }) => call === id);
  }

  has(instance: string): boolean {
    return this.#options.store.readSnapshot(instance) !== undefined;
  }

  /** Where `instance` stands at its last commit; a refusal for one no program here can read. */
  where(instance: string): Inspection {
    return this.#runtime.inspect(instance);
  }

  /**
   * Activates what the store left waiting, as a process starts, since the jobs it was running went
   * with the last one; plans every other wake, and tells of what is stuck.
   */
  resume(): void {
    const mine = this.#kept().filter(([instance]) => !this.#elsewhere(instance));
    for (const [instance, stands] of mine) {
      if (stands instanceof Error) {
        this.#options.report?.refused?.(instance, stands);
      } else if (stands.state.kind === 'panicked') {
        this.#options.report?.frozen?.(instance, stands.state);
      } else if (stands.waitingAt.length > 0) {
        this.#wake(instance);
      } else {
        this.#wakes.arm(instance);
      }
    }
  }

  /** The instances only an operator moves on. */
  frozen(): readonly Stuck[] {
    return this.#kept().flatMap(([name, stands]): Stuck[] => {
      if (stands instanceof Error) {
        return [{ name, refused: stands.message }];
      }
      const { state } = stands;
      return state.kind === 'panicked' ? [{ name, ...stands, state }] : [];
    });
  }

  /**
   * How many unfinished instances each program holds, by its hash: the one that runs them, or
   * for a refused one, the one that committed it.
   */
  versions(): Readonly<Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const [instance, stands] of this.#kept()) {
      const hash = this.#holder(instance, stands);
      if (hash !== undefined) {
        counts[hash] = (counts[hash] ?? 0) + 1;
      }
    }
    return counts;
  }

  /** Runs a frozen instance's failed step again; where it stands after. */
  retry(instance: string): Promise<InstanceState> {
    return this.#recover(instance, this.#runtime.retry);
  }

  /** Ends a frozen instance for good; where it stands after. */
  end(instance: string): Promise<InstanceState> {
    return this.#recover(instance, this.#runtime.terminate);
  }

  /** Plans the wake of an instance the store got another way than by an activation here. */
  arm(instance: string): void {
    this.#wakes.arm(instance);
  }

  /** Stops waking `instance`, before its snapshot is removed. */
  disarm(instance: string): void {
    this.#wakes.disarm(instance);
  }

  /** Whether an activation runs or waits to. */
  busy(): boolean {
    return this.#turns.busy();
  }

  /** Resolves once no activation runs or waits to. */
  idle(): Promise<void> {
    return this.#turns.idle();
  }

  /** One activation of `instance`, by whoever holds its turn. */
  async #activated(
    instance: string,
    call?: HostContextCall,
    program?: DeployedProgram,
  ): Promise<Activation> {
    const runs = this.has(instance)
      ? this.#runtime.programOf(instance)
      : (program ?? this.programs.at(-1) ?? noProgram());
    const ran = await runs.activate(instance, {
      externs: this.#externsOf(runs),
      ...(call === undefined ? {} : { call }),
    });
    this.#settle(instance, ran, runs);
    return ran;
  }

  #inTurn<Result>(instance: string, work: () => Promise<Result>): Promise<Result> {
    return this.#turns.take(this.#options.turnOf?.(instance) ?? instance, work);
  }

  #externsOf(program: DeployedProgram): HostExterns {
    const { externs = {} } = this.#options;
    return typeof externs === 'function' ? externs(program) : externs;
  }

  /**
   * Where `instance`, which the store holds, stands, or why nothing here reads it: no program
   * deployed stands for it, or its row is no snapshot this version reads.
   */
  #standing(instance: string): Inspection | Refusal | FormatError {
    try {
      return this.#runtime.inspect(instance);
    } catch (error) {
      if (error instanceof Refusal || error instanceof FormatError) {
        return error;
      }
      throw error;
    }
  }

  /** The hash of the program holding the unfinished `instance`, which stands as `stands`. */
  #holder(instance: string, stands: Inspection | Refusal | FormatError): string | undefined {
    if (stands instanceof FormatError) {
      return undefined;
    }
    if (stands instanceof Refusal) {
      return this.#runtime.committedBy(instance);
    }
    const unfinished = stands.waitingAt.length > 0 || stands.state.kind === 'panicked';
    return unfinished ? this.#runtime.programOf(instance).hash : undefined;
  }

  #elsewhere(instance: string): boolean {
    return this.#options.elsewhere?.(instance) ?? false;
  }

  /** Every instance the store holds, with where it stands. */
  #kept(): readonly (readonly [string, Inspection | Refusal | FormatError])[] {
    return this.#options.store.instances().map((each) => [each, this.#standing(each)] as const);
  }

  #readable(instance: string): Inspection | undefined {
    const stands = this.has(instance) ? this.#standing(instance) : undefined;
    return stands instanceof Error ? undefined : stands;
  }

  /** What an activation leaves to do: its records told, and every wake it changed planned. */
  #settle(instance: string, ran: Activation, program: DeployedProgram): void {
    const { report, ran: heard } = this.#options;
    report?.logs?.(ran.logs);
    for (const ended of ran.ended) {
      const state = this.#readable(ended)?.state;
      if (state?.kind === 'panicked') {
        report?.frozen?.(ended, state);
      }
    }
    [instance, ...ran.spawned].forEach(this.#wakes.arm);
    this.#wakes.wakeAwaitersOf(ran.ended);
    heard?.(instance, ran, program);
  }

  #wake(instance: string): void {
    const { report, retryAfter = A_MINUTE } = this.#options;
    this.activate(instance).catch((error: unknown) => {
      report?.failed?.(instance, error);
      if (retryAfter !== 'never') {
        this.#wakes.wakeAt(instance, this.#clock.now() + retryAfter);
      }
    });
  }

  /** Recovers a frozen instance as `how` does, in its turn; afterwards it runs on like any other. */
  async #recover(instance: string, how: Runtime['retry']): Promise<InstanceState> {
    const state = await this.#inTurn(instance, async () => {
      const externs = this.#externsOf(this.#runtime.programOf(instance));
      const advanced = await how(instance, { externs });
      this.#options.report?.logs?.(advanced.logs);
      advanced.spawned.forEach(this.#wakes.arm);
      return advanced.state;
    });
    return state.kind === 'waiting' ? (await this.activate(instance)).state : state;
  }
}

function noProgram(): never {
  throw new Refusal('unknownDefinition', 'The host runs no program.');
}
