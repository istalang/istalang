/**
 * The pipeline the goldens run on, and the one folder that knows it: a new pipeline replaces this
 * folder and nothing else of the runner (docs/work/done/ir-first/contracts.md, "Goldens").
 *
 * Today's compiles a program to its Definition, emits it as JavaScript and runs it on the one run
 * (src/runtime), on a manual clock that moves only to the next due timer, from 0, and the
 * all-zero seed, so timers and random values repeat. A program runs its `main` as a host starts
 * it; a scenario's steps drive the host API (scenario-run.ts). A host module is loaded afresh for
 * each run, since it may keep state: the state a run's host keeps is its own module's, never a
 * module it imports.
 *
 * Compiling is apart from running, so whatever runs a program many ways compiles it once.
 */

import { join } from 'node:path';
import { loadHostModule } from '../../../src/cli/hosts/host-module.ts';
import { overCheckedStd } from '../../../src/compiler/binder/bind.test-kit.ts';
import { compileProgram, diagnose } from '../../../src/compiler/compile.ts';
import type { ModuleId } from '../../../src/compiler/program/module-ids.ts';
import type { Program } from '../../../src/compiler/program/program.ts';
import { type EncodedDefinition, encodeDefinition } from '../../../src/definition/definition.ts';
import { keyedTablesOf } from '../../../src/definition/run/program-identity.ts';
import type { Definition } from '../../../src/definition/tables/index.ts';
import { isError } from '../../../src/foundation/diagnostics/diagnostic.ts';
import { failureMessage } from '../../../src/foundation/language/failure-messages.ts';
import { memo } from '../../../src/foundation/structures/memo/index.ts';
import { moduleIdIn } from '../../../src/project/file-loader.test-kit.ts';
import { tempProject } from '../../../src/project/project.test-kit.ts';
import { loadProject } from '../../../src/project/project.ts';
import { ManualClock } from '../../../src/runtime/clock.ts';
import {
  callHostExtern,
  type HostCall,
  type HostExterns,
} from '../../../src/runtime/host/boundary/host-natives.ts';
import type { WorldProgram } from '../../../src/runtime/host/programs/program.ts';
import { testSideRunner } from '../../../src/runtime/host/side-program.test-kit.ts';
import { type Start, startLive } from '../../../src/runtime/program.ts';
import { compiledInProcess } from '../../../src/runtime/run/compiled/in-process.ts';
import type { CompiledProgram } from '../../../src/runtime/run/compiled/instantiation.ts';
import type { HolderTestMode } from '../../../src/runtime/run/holders/lifetimes/index.ts';
import { stdNatives } from '../../../src/stdlib/natives.ts';
import { stdAlone } from '../../../src/stdlib/std-base.ts';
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

/**
 * Done to a program loaded before it compiles, to a module it roots, such as numbering its
 * identities in an order of its own.
 */
export type Prepare = (program: Program, module: ModuleId) => void;

/** What a compile may choose: the starts it keeps. */
interface CompileChoices {
  /** The only starts kept, as `ista build --start` names them. */
  readonly starts?: readonly string[];
}

/** The module `text` at `path` in `directory` and the program it loads into, over the checked std. */
export function loadedAt(directory: string, path: string, text: string) {
  return overCheckedStd(testSideRunner, (std) => loadedOver(std, directory, path, text));
}

/**
 * What `loadedAt` gives, over a std parsed for it alone and a checker taking over nothing: a program
 * to prepare, since identities are numbered per process by their nodes, so what is done to it comes
 * before anything numbered the std's (../../sweep/checks/compile-order.ts).
 */
export function loadedApart(directory: string, path: string, text: string) {
  return loadedOver(stdAlone(), directory, path, text);
}

function loadedOver(previous: Program, directory: string, path: string, text: string) {
  const id = moduleIdIn(join(directory, path), directory);
  const { program } = loadProject(directory, [], {
    buffers: [{ id, label: path, read: () => text }],
    sideRunner: testSideRunner,
    previous,
  });
  return { program, id };
}

/**
 * The module `text` at `path` in `directory` compiled as `choices` say; or the first error it
 * reports. The project is loaded as `ista` loads one from disk (`loadProject`), its other modules,
 * host module and layout read there; in-memory cases load through `batchOf` instead.
 */
export function compiledAt(
  directory: string,
  path: string,
  text: string,
  { starts }: CompileChoices = {},
): Compiled | { readonly problem: string } {
  const { program, id } = loadedAt(directory, path, text);
  const compilation = compileProgram(program, id, { starts });
  if (compilation.kind === 'compiled') {
    return { program, entry: id, definition: compilation.definition };
  }
  const [error] = errorsOf(program);
  return {
    problem: error === undefined ? compilation.kind : `error ${error.code}: ${error.message}`,
  };
}

/** The errors `program`'s modules report. */
export function errorsOf(program: Program) {
  return [...diagnose(program).values()].flatMap(({ diagnostics }) => diagnostics.filter(isError));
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
export interface Observing {
  readonly readBack?: ReadBack;
  readonly holderTestMode?: HolderTestMode;
}

/** A way a program runs: how it starts beside its start's key, and how the run is observed. */
export interface RunWay {
  readonly start?: Start;
  readonly observing?: Observing;
}

/**
 * Writes in place where one holder is counted, every count audited at each commit
 * (host/instances/snapshot/count-audit.ts) and every copy a write pays checked for the `clone` that
 * asked for it (runtime/testing/copy-causes.ts), as in a test build.
 */
const audited = { audits: true, checksCopyCauses: true };

/**
 * The ways a program runs that must each show what value semantics shows (proposal 25B, rule 3):
 * counted, copying on every write, which keeps value semantics whatever the counts say, and
 * crashing at every await, each segment read back from its snapshot, so the counts and sharing a
 * commit keeps are those the run had.
 */
export const valueSemanticsWays: Readonly<
  Record<'counted' | 'copyingEveryWrite' | 'crashingEveryAwait', RunWay>
> = {
  counted: { observing: { holderTestMode: audited } },
  copyingEveryWrite: { observing: { holderTestMode: { copiesEveryWrite: true } } },
  crashingEveryAwait: { start: { crashEveryAwait: true }, observing: { holderTestMode: audited } },
};

/**
 * Each Definition's build and encoding, made once however many of its starts run: a batch
 * (../../conformance/harness/batch.ts) starts hundreds from one Definition, and a run keeps its
 * state in its instance, never in the build it instantiates.
 */
const worldPrograms = new WeakMap<Definition, WorldProgram>();
const encodings = new WeakMap<Definition, EncodedDefinition>();

/** `definition` encoded, as a host deploys it, once however many ask. */
export function encodedDefinitionOf(definition: Definition): EncodedDefinition {
  return memo(encodings, definition, () => encodeDefinition(definition));
}

/** `definition` as a world runs it, its tables and its build, once however many ask. */
export function worldProgramOf(definition: Definition): WorldProgram {
  return memo(worldPrograms, definition, () => ({
    ...keyedTablesOf({ definition }),
    code: compiledInProcess(definition),
  }));
}

/** What running `definition`'s `main` on the run showed, started as `start` says. */
async function shownByRun(
  definition: Definition,
  host: RecordingHost = recording({}),
  start: Start = {},
  { readBack, holderTestMode }: Observing = {},
): Promise<Observation> {
  const binding = {
    natives: stdNatives,
    clock: new ManualClock(),
    seed: new Uint8Array(32),
    ...(holderTestMode === undefined ? {} : { holderTestMode }),
  };
  const world = worldProgramOf(definition);
  const { code } = world;
  const live = readBack === undefined ? { code } : { code, readBack: () => readBack(definition) };
  const { end, logs } = await startLive(world, binding, { ...start, externs: host.externs }, live);
  const shown = { logs: logs.map(logLine), hostCalls: host.calls };
  switch (end.kind) {
    case 'finished':
      return { ending: { outcome: end.encoded?.text ?? 'unencoded' }, ...shown };
    case 'failed':
      return { ending: panicEnding(failureMessage(end.failure), end.failure.trace), ...shown };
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

/** The externs `program`'s host module implements, loaded afresh; none without one. */
export async function hostOf({ directory, host }: ProgramRun): Promise<HostExterns> {
  return host === undefined ? {} : await freshHost(`${directory}${host}`);
}
