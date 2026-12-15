/**
 * Starting a compiled program's live code, as a host does (§17.3; ir-first design, decision 10): the
 * one host binding (host/binding.ts), with a store of the start's own, serves `ista build`'s output
 * (`istalang/live`) and the goldens as a host's runtime serves `ista run`.
 *
 * - A start is given the program's code, compiled once: a built program's when it was built
 *   (live/program.ts), a program in process by its caller (run/compiled/in-process.ts); so the
 *   runtime library a browser loads reaches no codegen. Each start is a run of its own.
 * - A start runs the start entry its key names, `main`'s with none (host/entries/starts.ts), with
 *   the host's JSON arguments, and drives the run until the outcome settles: what is ready first,
 *   then what arrives from a host, then the clock to the next timer, while anything is left to wait
 *   for. The outcome is the JSON its start encoded; a panic ends the run with its message and
 *   trace.
 */

import type { KeyedTables } from '../definition/tables/run-tables.ts';
import { jsonTypeOf, plainOfJson } from '../definition/values/json-values.ts';
import type { HostBinding } from './host/binding.ts';
import type { HostExterns } from './host/boundary/host-natives.ts';
import { Hosting } from './host/entries/hosting.ts';
import { deployed } from './host/entries/programs.ts';
import type { LogRecord } from './instance-state.ts';
import type { CompiledProgram } from './run/compiled/instantiation.ts';
import { memoryStore } from './store.ts';

/** What a start is bound to: a host binding but for the store and reports, its own (`startLive`). */
type StartBinding = Omit<HostBinding, 'store' | 'reports'>;

/** How a live start ended: its outcome as JSON, its panic, or waiting on nothing left to come. */
export type LiveEnd =
  | { readonly kind: 'finished'; readonly outcome: unknown; readonly text: string }
  | { readonly kind: 'panicked'; readonly message: string; readonly trace: string }
  | { readonly kind: 'unsettled' };

interface LiveRun {
  readonly end: LiveEnd;
  readonly logs: readonly LogRecord[];
}

/** What a start names: its key, `main`'s without one, its arguments as JSON, the run's name. */
export interface Start {
  readonly key?: string;
  readonly arguments?: readonly unknown[];
  readonly instance?: string;
  /** Whether the contexts it makes crash at every await (§18). */
  readonly crashEveryAwait?: boolean;
  /** The host's externs, written against JSON, which it binds the program's to (§17.2). */
  readonly externs?: HostExterns;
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
  { tables, hash }: KeyedTables,
  binding: StartBinding,
  start: Start,
  live: LiveCode,
): Promise<LiveRun> {
  const logs: LogRecord[] = [];
  const program = { tables, hash, code: live.code };
  const { readBack } = live;
  const { externs } = start;
  const hosting = new Hosting(
    {
      ...binding,
      store: memoryStore(),
      reports: { logs: (records) => logs.push(...records), panicked: () => undefined },
    },
    () => (readBack === undefined ? program : { ...program, code: readBack() }),
  );
  const started = deployed(hosting, program);
  const { state, logs: own } = await started.start(start.instance ?? 'run', {
    ...(externs === undefined ? {} : { externs }),
    ...(start.key === undefined ? {} : { function: start.key }),
    ...(start.arguments === undefined ? {} : { arguments: start.arguments }),
    ...(start.crashEveryAwait === undefined ? {} : { crashEveryAwait: start.crashEveryAwait }),
  });
  logs.push(...own);
  switch (state.kind) {
    case 'finished':
      return {
        end: {
          kind: 'finished',
          outcome: plainOfJson(state.encoded ?? state.outcome, jsonTypeOf(tables.types)),
          text: started.outcomeText(state),
        },
        logs,
      };
    case 'panicked':
    case 'terminated':
      return { end: { kind: 'panicked', message: state.message, trace: state.trace }, logs };
    default:
      return { end: { kind: 'unsettled' }, logs };
  }
}
