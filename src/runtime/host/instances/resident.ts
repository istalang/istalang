/**
 * An ista instance of a host's world, resident in memory while the world holds it (§14): its run,
 * the snapshot it last committed, and what its segment since then did, which leaves it only at its
 * next commit (commits.ts).
 */

import { hexToBytes } from '@noble/hashes/utils.js';
import type { InstanceReference } from '../../../definition/tables/instance-reference.ts';
import type { KeyedTables } from '../../../definition/tables/run-tables.ts';
import { copied } from '../../../definition/values/replacing.ts';
import type { Value } from '../../../definition/values/values.ts';
import type { LogRecord, StartOptions } from '../../instance-state.ts';
import type { CompiledProgram } from '../../run/compiled/instantiation.ts';
import type { InstanceEnd, InvocationEnd } from '../../run/instances/instances.ts';
import type { HostCallInto, Invocation } from '../../run/instances/invocations.ts';
import type { Run } from '../../run/run.ts';
import type { PersistedStatus, Replay, Snapshot } from './snapshot/format.ts';
import { hearsNothing, rootInvocation } from './snapshot/restore.ts';

/** The program a world runs: the tables its run reads, the hash it is known by, its code. */
export interface WorldProgram extends KeyedTables {
  readonly code: CompiledProgram;
}

/**
 * What calls into a context (§17.1): the program it runs, which a context it makes runs too, and
 * the options such a context keeps (§18). A live run's start gives them, or a host calling in.
 */
export interface CallingProgram {
  readonly program: WorldProgram;
  readonly options: StartOptions;
}

/**
 * What makes a resident: a new one, active, of the seed of its random source (derived from the
 * host's for a context, a draw of its parent's for one spawned), the instances it was spawned
 * from, nearest first, and whether it crashes at every await (§18); or one read back from the
 * store, as the snapshot it last committed says it all.
 */
export type ResidentMade =
  | {
      readonly name: string;
      readonly program: WorldProgram;
      readonly seed: Uint8Array;
      readonly lineage?: readonly string[];
      readonly crashEveryAwait: boolean;
    }
  | { readonly name: string; readonly program: WorldProgram; readonly committed: Snapshot };

/** Something waking a segment, applied to the run; a rerun applies it again. */
export type Input = (run: Run) => void;

export class Resident {
  readonly name: string;
  readonly program: WorldProgram;
  readonly seed: Uint8Array;
  /** The instances it was spawned from, nearest first (§17.1). */
  readonly lineage: readonly string[];
  crashEveryAwait: boolean;
  /** The instance encoding its outcome, a spawned instance's whose type a codec writes (§17.4). */
  encoder: InstanceReference | undefined;
  /** Whether its panic terminates it at once, as an isolated instance's does (§17.1). */
  terminatesOnPanic = false;
  status: PersistedStatus;
  run: Run;
  /**
   * The snapshot it last committed, if it ever did, as read: the store's text is written once, and
   * never read back while it is resident.
   */
  committed: Snapshot | undefined;
  /** Whether it was spawned and hasn't run yet. */
  unstarted: boolean;
  /** What woke its segment, since its last commit. */
  inputs: Input[] = [];
  /**
   * The call that started its segment since its last commit, which a retry of that segment runs
   * again (§12); none for a segment a timer or another instance started.
   */
  replay: Replay | undefined;
  /** When its segment started: the time its clock reads all segment long. */
  startedAt = 0n;
  /**
   * What leaves it at its next commit: what its segment did to others and its log records, which a
   * failed segment never did (§14), and what its end tells the calls still waiting on it, which leaves
   * it all the same.
   */
  effects: (() => void)[] = [];
  logs: LogRecord[] = [];
  endings: (() => void)[] = [];
  /** Where its log records go while a host advances it itself, rather than to the host's reports. */
  heardBy: ((records: readonly LogRecord[]) => void) | undefined;
  /** The answers of the calls into it running as it last committed, by their futures' ids. */
  answers = new Map<number, Invocation>();
  /** What waits on its end, told as it commits one (§17.1). */
  readonly endWatchers: ((end: InstanceEnd) => void)[] = [];
  /** The instances it spawned in the segment committing next. */
  spawned: string[] = [];

  constructor(made: ResidentMade, runOf: (resident: Resident) => Run) {
    this.name = made.name;
    this.program = made.program;
    if ('committed' in made) {
      const { committed } = made;
      this.seed = hexToBytes(committed.seed);
      this.lineage = committed.lineage;
      this.status = committed.status;
      this.crashEveryAwait = committed.crashEveryAwait;
      this.encoder = committed.encoder;
      this.terminatesOnPanic = committed.terminatesOnPanic;
      this.committed = committed;
    } else {
      this.seed = made.seed;
      this.lineage = made.lineage ?? [];
      this.status = { kind: 'active' };
      this.crashEveryAwait = made.crashEveryAwait;
      this.encoder = undefined;
    }
    this.unstarted = false;
    this.run = runOf(this);
  }

  /** Whether its instance has ended: finished, panicked or terminated. */
  get ended(): boolean {
    return this.status.kind !== 'active';
  }

  /**
   * Applies `input` to its run, starting its segment at `at` if none is going, which `replay` runs
   * again if it is a call.
   */
  feed(input: Input, at: bigint, replay?: Replay): void {
    if (this.inputs.length === 0) {
      this.beginSegment(at);
      this.replay = replay;
    }
    this.inputs.push(input);
    input(this.run);
  }

  /**
   * Starts a segment at `at`: its clock reads `at` all segment long, and its run's fuel is whole
   * again (§14), so a segment run again reads and spends what its first run did.
   */
  beginSegment(at: bigint): void {
    this.startedAt = at;
    this.run.fuel.refill();
  }

  /** Starts a segment at `at` firing its timers due by then, if any are; whether any were. */
  wake(at: bigint): boolean {
    const due = this.run.timers.next();
    if (due === undefined || due > at) {
      return false;
    }
    this.feed((run) => run.fireDue(at), at);
    return true;
  }

  /** The input starting the call it was spawned to run, which its end is what that gives. */
  starting(closure: Value): Input {
    return (run) => {
      run.invoke(receivedIn(run, closure), [], rootInvocation(run, this.encoder));
    };
  }

  /**
   * The input running `replay` again: a call into it answers nobody, its caller told of the panic,
   * which a panic again is the host's to hear.
   */
  replayed(replay: Replay): Input {
    if (replay.kind === 'start') {
      return this.starting(replay.call);
    }
    const { call: closure, passed } = replay;
    const call = { closure, passed, hears: hearsNothing };
    return invoking(
      call,
      invocationOf(call, () => undefined),
    );
  }

  /** How it ended, as what waits on its end is told; undefined while it runs. */
  get end(): InstanceEnd | undefined {
    return endOf(this.status);
  }
}

/**
 * A call into an instance: the closure it calls and what it passes, and whether its caller hears
 * the instance's panic: not once it let go of the call, and never the loop serving jobs, which
 * leaves it to the host (§17.3); a host's call, which a snapshot keeps (host-answers.ts).
 */
export interface CallInto {
  readonly closure: Value;
  readonly passed: readonly Value[];
  readonly hears: () => boolean;
  readonly host?: HostCallInto;
}

/** The invocation of `call` in an instance, `answer` told how it ended. */
export function invocationOf(
  { hears, host }: CallInto,
  answer: (end: InvocationEnd) => void,
): Invocation {
  return { answer, root: false, hears, ...(host === undefined ? {} : { host }) };
}

/** The input starting `call` in an instance as `invocation`. */
export function invoking({ closure, passed }: CallInto, invocation: Invocation): Input {
  return (run) => {
    const given = passed.map((each) => receivedIn(run, each));
    run.invoke(receivedIn(run, closure), given, invocation);
  };
}

/** The input withdrawing `invocation`, if it still runs (run/instances/invocations.ts). */
export function withdrawing(invocation: Invocation): Input {
  return (run) => run.invocations.withdraw(invocation);
}

/** A copy of `value`, from outside `run`, held by the call `run` is invoked with. */
function receivedIn(run: Run, value: Value): Value {
  return run.lifetimes.adopt(copied(value));
}

/** How an instance in `status` ended; undefined while it runs. */
function endOf(status: PersistedStatus): InstanceEnd | undefined {
  switch (status.kind) {
    case 'finished':
      return {
        kind: 'finished',
        outcome: status.outcome,
        ...(status.encoded === undefined ? {} : { encoded: status.encoded }),
      };
    case 'panicked':
    case 'terminated':
      return { kind: 'panicked', message: status.message, trace: status.trace };
    case 'active':
      return undefined;
    default: {
      const unhandled: never = status;
      return unhandled;
    }
  }
}

/**
 * Which of `residents` runs next: the one whose waiting turn arrived first among every run's, so
 * what settles first runs first, whichever instance waits on it (§15.2); else the first made.
 */
export function firstArrived(residents: ReadonlySet<Resident>): Resident | undefined {
  let first: Resident | undefined;
  for (const resident of residents) {
    const at = resident.run.arrivals.first;
    const firstAt = first?.run.arrivals.first;
    if (first === undefined || (at !== undefined && (firstAt === undefined || at < firstAt))) {
      first = resident;
    }
  }
  return first;
}
