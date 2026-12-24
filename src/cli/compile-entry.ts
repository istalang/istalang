/**
 * The program a command runs or builds (§17.1, proposal 18): the one rooted at the entry module,
 * compiled once the code it uses checks clean, of every start, which needs a `live async fn main()` there, or
 * only those named (`ista build --start`), its interface described when asked
 * (`ista build --interface`). An entry is
 * named as a program of the package the toolchain runs in (its manifest's `programs`, `main` by
 * default), or as a file's path, `.ista` implied, whose package is the nearest manifest above it.
 * Diagnostics, warnings included, go to the error stream as `check` renders them; what stopped it is
 * an exit code.
 *
 * A program's constants' calls run as it is checked (§5.1), on the runner of what a build runs as it
 * compiles (definition/run/side-programs.ts), loaded when a command first compiles
 * (`loadedSideRunner`), so one that doesn't (`fmt`, the package manager) never loads the runtime
 * and the std's natives.
 */

import { dirname, relative, resolve } from 'node:path';
import { type Command, InvalidArgumentError } from 'commander';
import {
  type BuildRequest,
  compileProgram,
  type DescribedBuild,
  diagnose,
} from '../compiler/compile.ts';
import { type ModuleId, moduleIdOf } from '../compiler/program/module-ids.ts';
import type { Program } from '../compiler/program/program.ts';
import { defaultSideFuel, type SideProgramRunner } from '../definition/run/side-programs.ts';
import type { Definition } from '../definition/tables/index.ts';
import { packageRoot } from '../foundation/language/names/path-segments.ts';
import { memo } from '../foundation/structures/memo/index.ts';
import { isProgramName, type PackageProgram } from '../packages/manifest.ts';
import { fileOfModule, type ProjectPlace } from '../project/file-loader.ts';
import { packageRootOf } from '../project/package-root.ts';
import { readManifest } from '../project/packages/manifests.ts';
import { noPackages } from '../project/packages/package-layout.ts';
import { loadProject } from '../project/project.ts';
import { type CliEnvironment, type ExitCode, exitCodes } from './command.ts';
import { reportDiagnostics, reportUnloadable } from './report.ts';

/** The program `ista run` and `ista build` take when none is named. */
const defaultProgram = 'main';

/**
 * The program `name`, as `programs` (a manifest's) gives it: `main` is `/pkg/main` unless the
 * manifest names it, so a package with no manifest still runs its `main`.
 */
function programNamed(
  programs: ReadonlyMap<string, PackageProgram>,
  name: string,
): PackageProgram | undefined {
  const implied = name === defaultProgram ? { main: `${packageRoot}/main`, hosts: [] } : undefined;
  return programs.get(name) ?? implied;
}

/** A command's exit code for why it has nothing to compile. */
interface Stopped {
  readonly exit: ExitCode;
}

/**
 * The Definition of the program `entry` names (the default program when it names none), built as
 * `build` asks; or the exit code for why there is none.
 */
export function compiledEntry(
  environment: CliEnvironment,
  entry: string | undefined,
  sideRunner: SideProgramRunner,
  build: BuildRequest = {},
):
  | ({
      readonly definition: Definition;
      readonly main: Extract<ReturnType<typeof compileProgram>, { kind: 'compiled' }>['main'];
      readonly described?: DescribedBuild;
    } & LoadedEntry)
  | Stopped {
  const loaded = loadedEntry(environment, entry, sideRunner);
  if ('exit' in loaded) {
    return loaded;
  }
  const compilation = compileProgram(loaded.program, loaded.root, build);
  reportDiagnostics(compilation.diagnostics, environment.writeError);
  return compilation.kind === 'compiled'
    ? { ...compilation, ...loaded }
    : stoppedBy(environment, loaded.path, compilation);
}

/** The program an entry names, loaded from its package. */
export interface LoadedEntry {
  readonly program: Program;
  /** Where its package's files are. */
  readonly place: ProjectPlace;
  /** The entry module's path, as messages name it. */
  readonly path: string;
  /**
   * The name its manifest gives it, if it was named so, and the hosts listed there: a program named
   * by its file's path lists none.
   */
  readonly listed: { readonly name: string; readonly hosts: readonly string[] } | undefined;
}

/**
 * The program rooted at the module `entry` names, its constants' calls run on `sideRunner`; or why it
 * has none.
 */
function loadedEntry(
  environment: CliEnvironment,
  entry: string | undefined,
  sideRunner: SideProgramRunner,
): (LoadedEntry & { readonly root: ModuleId }) | Stopped {
  const located = entryFileOf(environment, entry);
  if ('exit' in located) {
    return located;
  }
  const { program, place, named, unloadable } = loadProject(environment.cwd, [located.path], {
    root: located.root,
    sideRunner,
  });
  const [root] = named;
  if (root === undefined) {
    reportUnloadable(unloadable, environment.writeError);
    return { exit: exitCodes.couldNotRun };
  }
  return { program, place, root, path: located.path, listed: located.listed };
}

/** Reports why `path`'s program wasn't compiled; the exit code it stops with. */
function stoppedBy(
  environment: CliEnvironment,
  path: string,
  compilation: Exclude<ReturnType<typeof compileProgram>, { readonly kind: 'compiled' }>,
): Stopped {
  switch (compilation.kind) {
    case 'failed':
      return { exit: exitCodes.problems };
    case 'unstartable':
      for (const { text, reasons } of compilation.names) {
        environment.writeError(`ista: ${path} has no function a host may start named '${text}'.\n`);
        for (const reason of reasons) {
          environment.writeError(`  ${reason}\n`);
        }
      }
      return { exit: exitCodes.problems };
    case 'clashingStarts':
      for (const { key, functions } of compilation.clashes) {
        environment.writeError(
          `ista: ${path} has starts of ${functions.map((name) => `'${name}'`).join(' and ')} both keyed '${key}'; rename one.\n`,
        );
      }
      return { exit: exitCodes.problems };
    case 'unconstant':
      for (const name of compilation.names) {
        environment.writeError(`ista: ${path} has no top-level constant named '${name}'.\n`);
      }
      return { exit: exitCodes.problems };
    default: {
      const unhandled: never = compilation;
      return unhandled;
    }
  }
}

/**
 * The file `entry` names, as a path from `environment.cwd` that messages show, its package's root,
 * and what its manifest lists it as; or why it names none.
 */
function entryFileOf(
  environment: CliEnvironment,
  entry: string | undefined,
): (Pick<LoadedEntry, 'path' | 'listed'> & { readonly root: string }) | Stopped {
  const { cwd } = environment;
  if (entry !== undefined && !isProgramName(entry)) {
    const path = entry.endsWith('.ista') ? entry : `${entry}.ista`;
    return { path, root: packageRootOf(dirname(resolve(cwd, path))), listed: undefined };
  }
  const root = packageRootOf(cwd);
  const read = readManifest(root);
  if (read.kind === 'invalid') {
    reportDiagnostics(diagnose(read.program), environment.writeError);
    return { exit: exitCodes.problems };
  }
  const programs = read.kind === 'read' ? read.value.programs : new Map<string, PackageProgram>();
  const name = entry ?? defaultProgram;
  const program = programNamed(programs, name);
  const id = program === undefined ? undefined : moduleIdOf(program.main);
  const file = id === undefined ? undefined : fileOfModule(id, { root, cwd, packages: noPackages });
  if (program === undefined || file === undefined) {
    const named = [...programs.keys()];
    environment.writeError(
      `ista: no program is named '${name}'${named.length === 0 ? '' : `; the package's are ${named.join(', ')}`}.\n`,
    );
    return { exit: exitCodes.couldNotRun };
  }
  return { path: relative(cwd, file), root, listed: { name, hosts: program.hosts } };
}

/** Each fuel's runner, one a process, so programs checked on it can start from each other's checks. */
const sideRunners = new Map<number | undefined, SideProgramRunner>();

/** The runner of a command's side programs, each start spending `fuel` at most, if given. */
export async function loadedSideRunner(fuel?: number): Promise<SideProgramRunner> {
  const [{ sideProgramRunner }, { stdNatives }] = await Promise.all([
    import('../runtime/host/side-program.ts'),
    import('../stdlib/natives.ts'),
  ]);
  return memo(sideRunners, fuel, () =>
    sideProgramRunner(stdNatives, fuel === undefined ? {} : { fuel }),
  );
}

/** What every command compiling a program takes of its constants' calls (§17.3). */
export interface ConstantFuelOption {
  readonly constantFuel?: number;
}

/** `command` taking `--constant-fuel`, the fuel each constant's call may spend as it is computed. */
export function withConstantFuel(command: Command): Command {
  return command.option(
    '--constant-fuel <units>',
    `the fuel each top-level constant's call may spend (default: ${defaultSideFuel})`,
    fuelUnits,
  );
}

/** `--constant-fuel`'s units, a whole number; refused otherwise. */
function fuelUnits(text: string): number {
  const units = Number(text);
  if (!Number.isSafeInteger(units) || units < 0) {
    throw new InvalidArgumentError('a whole number of fuel units');
  }
  return units;
}
