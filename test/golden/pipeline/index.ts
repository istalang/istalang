/**
 * The pipeline the goldens run on, and the one folder that knows it: a new pipeline replaces this
 * folder and nothing else of the runner (docs/work/done/ir-first/contracts.md, "Goldens").
 *
 * Today's compiles a program to its Definition, emits it as JavaScript and runs it on the one run
 * (src/runtime), on a manual clock that moves only to the next due timer, from 0, and the
 * all-zero seed, so timers and random values repeat. A program runs its `main` as a host starts
 * it; a scenario's steps drive the host API (scenario-run.ts); a suite runs through `ista test`,
 * which fixes its own clock and seed per test. A host module is loaded afresh for each run, since
 * it may keep state: the state a run's host keeps is its own module's, never a module it imports.
 *
 * Compiling is apart from running, so whatever runs a program many ways compiles it once.
 */

import { join } from 'node:path';
import { testModules } from '../../../src/cli/commands/test.ts';
import { loadHostModule } from '../../../src/cli/host-module.ts';
import type { RegisterNaming } from '../../../src/codegen/registers/names.ts';
import { compileProgram, diagnose } from '../../../src/compiler/compile.ts';
import type { ModuleId } from '../../../src/compiler/program/module-ids.ts';
import type { Program } from '../../../src/compiler/program/program.ts';
import { encodeDefinition } from '../../../src/definition/definition.ts';
import type { Definition } from '../../../src/definition/tables/index.ts';
import { keyedTablesOf } from '../../../src/definition/tables/run-tables.ts';
import { isError } from '../../../src/foundation/diagnostics/diagnostic.ts';
import { moduleIdIn } from '../../../src/project/file-loader.test-kit.ts';
import { tempProject } from '../../../src/project/project.test-kit.ts';
import { loadProject } from '../../../src/project/project.ts';
import { ManualClock } from '../../../src/runtime/clock.ts';
import {
  callHostExtern,
  type HostCall,
  type HostExterns,
} from '../../../src/runtime/host/boundary/host-natives.ts';
import { type Start, startLive } from '../../../src/runtime/program.ts';
import { compiledInProcess } from '../../../src/runtime/run/compiled/in-process.ts';
import type { CompiledProgram } from '../../../src/runtime/run/compiled/instantiation.ts';
import type { HolderTestMode } from '../../../src/runtime/run/holders/lifetimes/index.ts';
import { stdNatives } from '../../../src/stdlib/natives.ts';
import { hostCallLine, logLine, type Observation, panicEnding } from '../observation.ts';

/** A program to run: its module's text, at `path` in `directory`, and its host's module if any. */
export interface ProgramRun {
  readonly directory: string;
  readonly path: string;
  readonly text: string;
  readonly host?: string;
}

/** A suite's project: a directory on disk, or files a temporary project holds while it runs. */
export type SuiteProject =
  | { readonly directory: string }
  | { readonly files: Readonly<Record<string, string>> };

/**
 * A program compiled: what its module loaded into, that module, and the Definition running its
 * `main`.
 */
export interface Compiled {
  readonly program: Program;
  readonly entry: ModuleId;
  readonly definition: Definition;
}

/** What a compile may choose: what is done first to the program, and the starts it keeps. */
interface CompileChoices {
  /** Done to the program loaded, such as numbering its identities in an order of its own. */
  readonly prepare?: (program: Program, module: ModuleId) => void;
  /** The only starts kept, as `ista build --start` names them. */
  readonly starts?: readonly string[];
}

/** The module `text` at `path` in `directory` compiled as `choices` say; or the first error it reports. */
export function compiledAt(
  directory: string,
  path: string,
  text: string,
  { prepare, starts }: CompileChoices = {},
): Compiled | { readonly problem: string } {
  const id = moduleIdIn(join(directory, path), directory);
  const { program } = loadProject(directory, [], {
    buffers: [{ id, label: path, read: () => text }],
  });
  prepare?.(program, id);
  const compilation = compileProgram(program, id, starts);
  if (compilation.kind === 'compiled') {
    return { program, entry: id, definition: compilation.definition };
  }
  const [error] = [...diagnose(program).values()].flatMap(({ diagnostics }) =>
    diagnostics.filter(isError),
  );
  return {
    problem: error === undefined ? compilation.kind : `error ${error.code}: ${error.message}`,
  };
}

/** A host's externs, and the calls they were given, in order, as observation lines. */
interface RecordingHost {
  readonly externs: HostExterns;
  readonly calls: readonly string[];
}

/** `externs`, recording every call they are given. */
export function recording(externs: HostExterns): RecordingHost {
  const calls: string[] = [];
  return {
    calls,
    externs: Object.fromEntries(
      Object.entries(externs).map(([key, extern]) => [
        key,
        // The runtime gives every host extern its arguments, then the call (host-natives.ts).
        (...given: readonly unknown[]) => {
          const argumentValues = given.slice(0, -1);
          calls.push(hostCallLine(key, argumentValues));
          return callHostExtern(extern, argumentValues, given.at(-1) as HostCall);
        },
      ]),
    ),
  };
}

/** How many host modules this process loaded, which names each load's instance. */
let hostLoads = 0;

/**
 * The externs of the host module at `path`, as an instance of its own: a module may keep what it
 * served, and runs may overlap (a run a timed-out test left going, with the next test's).
 */
async function freshHost(path: string): Promise<HostExterns> {
  hostLoads += 1;
  const loaded = await loadHostModule(path, String(hostLoads));
  if (loaded.kind === 'unfit') {
    throw new Error(loaded.problem);
  }
  return loaded.externs;
}

/**
 * A second build of a Definition, which each run read back from a snapshot runs instead of the
 * first (docs/work/done/ir-first/contracts.md, "Typed-IR gate").
 */
type ReadBack = (definition: Definition) => CompiledProgram;

/**
 * How a run observed goes beside its start: each read back from a snapshot into `readBack`'s build,
 * and its holders in the test mode `holderTestMode` says (runtime/run/holders/lifetimes/).
 */
interface Observing {
  readonly readBack?: ReadBack;
  readonly holderTestMode?: HolderTestMode;
  /** How its code names registers: by index, as a debug build does, unless it says. */
  readonly naming?: RegisterNaming;
}

/** What running `definition`'s `main` on the run showed, started as `start` says. */
async function shownByRun(
  definition: Definition,
  host: RecordingHost = recording({}),
  start: Start = {},
  { readBack, holderTestMode, naming }: Observing = {},
): Promise<Observation> {
  const binding = {
    natives: stdNatives,
    clock: new ManualClock(),
    seed: new Uint8Array(32),
    ...(holderTestMode === undefined ? {} : { holderTestMode }),
  };
  const code = compiledInProcess(definition, naming === undefined ? {} : { naming });
  const live = readBack === undefined ? { code } : { code, readBack: () => readBack(definition) };
  const { end, logs } = await startLive(
    keyedTablesOf(encodeDefinition(definition)),
    binding,
    { ...start, externs: host.externs },
    live,
  );
  const shown = { logs: logs.map(logLine), hostCalls: host.calls };
  switch (end.kind) {
    case 'finished':
      return { ending: { outcome: end.text }, ...shown };
    case 'panicked':
      return { ending: panicEnding(end.message, end.trace), ...shown };
    default:
      return { ending: { unsettled: 'waiting' }, ...shown };
  }
}

/**
 * What running `definition`, compiled from `program`, showed, as `observing` says it runs.
 */
export async function observeCompiled(
  definition: Definition,
  program: ProgramRun,
  start: Start = {},
  observing: Observing = {},
): Promise<Observation> {
  const host = recording(await hostOf(program));
  return await shownByRun(definition, host, start, observing);
}

/** The directory `project`'s tests run in: its own, or a temporary one holding its files. */
export function suiteDirectory(project: SuiteProject): string {
  return 'files' in project ? tempProject(project.files) : project.directory;
}

/**
 * Runs the test modules `paths` in `project` as `ista test` does, every module under it without
 * any; throws with what it printed when the run doesn't pass.
 */
export async function runSuite(project: SuiteProject, paths: readonly string[]): Promise<void> {
  const directory = suiteDirectory(project);
  let out = '';
  let err = '';
  const code = await testModules(
    paths,
    { timeout: '5000' },
    {
      cwd: directory,
      write: (text) => {
        out += text;
      },
      writeError: (text) => {
        err += text;
      },
    },
  );
  if (code !== 0 || err !== '') {
    throw new Error(`ista test exited ${String(code)}:\n${out}${err}`);
  }
}

/** The externs `program`'s host module implements, loaded afresh; none without one. */
export async function hostOf({ directory, host }: ProgramRun): Promise<HostExterns> {
  return host === undefined ? {} : await freshHost(`${directory}${host}`);
}
