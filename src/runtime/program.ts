/**
 * Starting a compiled program's live code, as a host does (§17.3; ir-first design, decision 10): the
 * one host binding (host/binding.ts), with a store of the start's own, serves `ista build`'s output
 * (`ista/live`) and the goldens as a host's runtime serves `ista run`.
 *
 * - A start is given the program's code, compiled once: a built program's when it was built
 *   (live/program.ts), a program in process by its caller (run/compiled/in-process.ts); so the
 *   runtime library a browser loads reaches no codegen. Each start is a run of its own.
 * - A start runs the start entry its key names, `main`'s with none (host/entries/starts.ts), with
 *   the host's JSON arguments, and drives the run until the outcome settles: what is ready first,
 *   then what arrives from a host, then the clock to the next timer, while anything is left to wait
 *   for. It ends as a `LiveEnd` (definition/run/live-ends.ts): its value with the JSON its start
 *   encoded, or its typed failure.
 */

import type { KeyedTables } from '../definition/run/run-tables.ts';
import type { HostBinding, HostEntry } from './host/binding.ts';
import { EntryWorlds } from './host/entries/entry-worlds.ts';
import { deployed, type StartRun } from './host/entries/programs.ts';
import { onlyProgram } from './host/programs/known-programs.ts';
import type { LogRecord } from './instance-state.ts';
import type { CompiledProgram } from './run/compiled/instantiation.ts';
import { memoryStore } from './store.ts';

/**
 * What a start is bound to: a host binding but for the store and reports, its own (`startLive`), and
 * the budget, its entry's.
 */
type StartBinding = Omit<HostBinding, 'store' | 'reports' | 'budget'>;

/**
 * What a start names: its key, `main`'s without one, its arguments as JSON, the run's name; and
 * what it binds (`HostEntry`).
 */
export interface Start extends HostEntry {
  readonly key?: string | undefined;
  readonly arguments?: readonly unknown[];
  readonly instance?: string;
  /** Whether the contexts it makes crash at every await (§18). */
  readonly crashEveryAwait?: boolean;
}

/** The code a start runs. */
interface LiveCode {
  readonly code: CompiledProgram;
  /**
   * The code each run read back from a snapshot runs: `code`, but in a test of two builds of one
   * Definition (docs/work/done/ir-first/contracts.md), which gives another.
   */
  readonly readBack?: () => CompiledProgram;
}

/**
 * Starts `keyed`'s live code as `start` says, bound by `binding`, running `live`'s code; how it
 * ended. The ista instances it reaches are the world's, in a store of their own that ends with
 * the start, committed at every await as any host's are (§14).
 */
export async function startLive(
  keyed: KeyedTables,
  binding: StartBinding,
  start: Start,
  live: LiveCode,
): Promise<StartRun> {
  const { started, logs, instance, request } = deployedStart(keyed, binding, start, live);
  return withLogs(await started.startRun(instance, request), logs);
}

/**
 * `startLive` of simple code, run now rather than on a turn of its own (host/entries/programs.ts):
 * the build's side calls, run while the program is checked.
 */
export function startLiveNow(
  keyed: KeyedTables,
  binding: StartBinding,
  start: Start,
  live: LiveCode,
): StartRun {
  const { started, logs, instance, request } = deployedStart(keyed, binding, start, live);
  return withLogs(started.startRunNow(instance, request), logs);
}

/** `keyed`'s live code deployed as `start` asks, on a store of its own, its logs kept. */
function deployedStart(
  { tables, hash }: KeyedTables,
  binding: StartBinding,
  start: Start,
  live: LiveCode,
) {
  const logs: LogRecord[] = [];
  const program = { tables, hash, code: live.code };
  const { readBack } = live;
  const { key, instance = 'run', ...rest } = start;
  const entryWorlds = new EntryWorlds(
    {
      ...binding,
      store: memoryStore(),
      reports: { logs: (records) => logs.push(...records), panicked: () => undefined },
    },
    onlyProgram(() => (readBack === undefined ? program : { ...program, code: readBack() })),
  );
  // A key given as undefined stays one: the start refuses it (entries/starts.ts `functionNamed`).
  const request = { ...rest, ...('key' in start ? { function: key } : {}) };
  return { started: deployed(entryWorlds, program), logs, instance, request };
}

/** A start's end, with what the world logged before it and what its run logged. */
function withLogs({ end, logs: own }: StartRun, logs: LogRecord[]): StartRun {
  logs.push(...own);
  return { end, logs };
}
