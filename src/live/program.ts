/**
 * The runtime library's entry, `istalang/live`: a built program's module (`ista build`)
 * default-exports `program(…)` over its run tables, as definition/run/run-tables.ts embeds them,
 * and its code, which a host starts as any host starts a program (runtime/program.ts), on the std's
 * natives.
 *
 * - The module brings its code, compiled once at build time, so starting it compiles nothing, and
 *   its run tables as values with their hash, the toolchain's own, so they are neither decoded,
 *   validated nor encoded again to key them.
 * - A start names a function by key, `main` without one (a key that is undefined names none), with
 *   its arguments as JSON and the host's externs written against JSON (`HostExterns`,
 *   runtime/host/boundary/host-natives.ts). What doesn't fit refuses it before anything runs.
 * - It settles at the run's end with how it ended, with the records it logged. It reaches no Node
 *   built-in, so a browser runs it as a process does: time is the platform's clock, and its seed
 *   the platform's random bytes unless the host gives one.
 */

import type { LiveEnd } from '../definition/run/live-ends.ts';
import { type EmbeddedTables, embeddedTables } from '../definition/run/run-tables.ts';
import { type Clock, realTime } from '../runtime/clock.ts';
import type { Budget, HostEntry } from '../runtime/host/binding.ts';
import type { WorldProgram } from '../runtime/host/programs/program.ts';
import type { LogRecord } from '../runtime/instance-state.ts';
import { startLive } from '../runtime/program.ts';
import { freshSeed } from '../runtime/random-draws.ts';
import { Refusal } from '../runtime/refusal.ts';
import type { CompiledProgram } from '../runtime/run/compiled/instantiation.ts';
import { stdNatives } from '../stdlib/natives.ts';

/** What a host starts a program with. */
export interface LiveStart extends Pick<HostEntry, 'externs'> {
  /** The key of the function to start; `main` without one. */
  readonly function?: string;
  readonly arguments?: readonly unknown[];
  /** The run's name, which `runtime.id()` reads. */
  readonly name?: string;
  readonly clock?: Clock;
  /** The secret seed of its random values, 32 bytes; random by default. */
  readonly seed?: Uint8Array;
  /**
   * What each step may spend (§14, *Budgets*); unlimited by default. Its fuel only: a live run
   * commits no snapshot to cap.
   */
  readonly budget?: Pick<Budget, 'fuel'>;
}

/** How a run ended, with the records it logged. */
export type LiveEnded = LiveEnd & { readonly logs: readonly LogRecord[] };

export interface LiveProgram {
  /** The keys of the functions a host may start. */
  readonly starts: readonly string[];
  readonly start: (start?: LiveStart) => Promise<LiveEnded>;
  /**
   * The program as a host's runtime deploys it (runtime/host/index.ts `createRuntime`): its tables,
   * its identity, which a Definition of it has too, and its code.
   */
  readonly compiled: WorldProgram;
}

/** The program a built module's `embedded` run tables and its `code` make, started by a host. */
export function program(embedded: EmbeddedTables, code: CompiledProgram): LiveProgram {
  const keyed = embeddedTables(embedded);
  return {
    starts: keyed.tables.starts.map(({ key }) => key),
    compiled: { ...keyed, code },
    start: async (start = {}) => {
      // Absent, `function` means `main`; undefined, it is a key its host found nowhere, as one
      // read from a build that lacks the function is, and starting `main` for it would answer a
      // question nobody asked.
      if ('function' in start && start.function === undefined) {
        throw new Refusal(
          'notStartable',
          "A start's 'function' is undefined, which names no function of the program. Leave it out to start 'main'.",
        );
      }
      const { end, logs } = await startLive(
        keyed,
        {
          natives: stdNatives,
          clock: start.clock ?? realTime,
          seed: start.seed ?? freshSeed(),
        },
        {
          ...(start.function === undefined ? {} : { key: start.function }),
          ...(start.arguments === undefined ? {} : { arguments: start.arguments }),
          ...(start.name === undefined ? {} : { instance: start.name }),
          ...(start.externs === undefined ? {} : { externs: start.externs }),
          ...(start.budget === undefined ? {} : { budget: start.budget }),
        },
        { code },
      );
      return { ...end, logs };
    },
  };
}
