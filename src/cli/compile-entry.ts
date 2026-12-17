/**
 * The program a command runs or builds (§17.1, proposal 18): the one rooted at the entry module,
 * compiled once it checks clean, of every start, which needs a `live async fn main()` there, or
 * only those named (`ista build --start`), its interface described when asked
 * (`ista build --interface`). An entry is
 * named as a program of the package the toolchain runs in (its manifest's `programs`, `main` by
 * default), or as a file's path, `.ista` implied, whose package is the nearest manifest above it.
 * Diagnostics, warnings included, go to the error stream as `check` renders them; what stopped it is
 * an exit code.
 */

import { dirname, relative, resolve } from 'node:path';
import {
  compileProgram,
  type DescribedBuild,
  diagnose,
  diagnoseForRelease,
} from '../compiler/compile.ts';
import { type ModuleId, moduleIdOf } from '../compiler/program/module-ids.ts';
import type { Program } from '../compiler/program/program.ts';
import type { Definition } from '../definition/tables/index.ts';
import { isError } from '../foundation/diagnostics/diagnostic.ts';
import { packageRoot } from '../foundation/language/names/path-segments.ts';
import { isProgramName } from '../packages/manifest.ts';
import { fileOfModule } from '../project/file-loader.ts';
import { packageRootOf } from '../project/package-root.ts';
import { readManifest } from '../project/packages/manifests.ts';
import { noPackages } from '../project/packages/package-layout.ts';
import { loadProject } from '../project/project.ts';
import { type CliEnvironment, type ExitCode, exitCodes } from './command.ts';
import { reportDiagnostics, reportUnloadable } from './report.ts';

/** The program `ista run` and `ista build` take when none is named. */
const defaultProgram = 'main';

/**
 * The entry module of the program `name`, as `programs` (a manifest's) gives it: `main` is
 * `/pkg/main` unless the manifest names it, so a package with no manifest still runs its `main`.
 */
function programEntryOf(programs: ReadonlyMap<string, string>, name: string): string | undefined {
  return programs.get(name) ?? (name === defaultProgram ? `${packageRoot}/main` : undefined);
}

/** A command's exit code for why it has nothing to compile. */
interface Stopped {
  readonly exit: ExitCode;
}

/** What `ista build` asks of a compilation beyond `ista run`'s. */
interface EntryBuild {
  /** Only the starts it names. */
  readonly starts?: readonly string[] | undefined;
  /** The program's interface described, these constants exported. */
  readonly describe?: { readonly constants: readonly string[] } | undefined;
  /** Built for release: a use of a function marked `@BlocksRelease` refuses it (§17.3). */
  readonly release?: boolean;
}

/**
 * The Definition of the program `entry` names (the default program when it names none), built as
 * `build` asks; or the exit code for why there is none.
 */
export function compiledEntry(
  environment: CliEnvironment,
  entry: string | undefined,
  build: EntryBuild = {},
): { readonly definition: Definition; readonly described?: DescribedBuild } | Stopped {
  const loaded = loadedEntry(environment, entry, build.release === true);
  if ('exit' in loaded) {
    return loaded;
  }
  const compilation = compileProgram(loaded.program, loaded.root, build.starts, build.describe);
  return compilation.kind === 'compiled'
    ? compilation
    : stoppedBy(environment, loaded.path, compilation);
}

/**
 * The program rooted at the module `entry` names, its diagnostics reported, as a release build
 * reports them when `release` says; or why it has none, a use a release build refuses among them.
 */
function loadedEntry(
  environment: CliEnvironment,
  entry: string | undefined,
  release: boolean,
): { readonly program: Program; readonly root: ModuleId; readonly path: string } | Stopped {
  const located = entryFileOf(environment, entry);
  if ('exit' in located) {
    return located;
  }
  const { program, named, unloadable } = loadProject(environment.cwd, [located.path], {
    root: located.root,
  });
  const [root] = named;
  if (root === undefined) {
    reportUnloadable(unloadable, environment.writeError);
    return { exit: exitCodes.couldNotRun };
  }
  const diagnosed = release ? diagnoseForRelease(program) : diagnose(program);
  reportDiagnostics(diagnosed, environment.writeError);
  const refused = [...diagnosed.values()].some(({ diagnostics }) => diagnostics.some(isError));
  return release && refused ? { exit: exitCodes.problems } : { program, root, path: located.path };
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
    case 'noMain':
      environment.writeError(`ista: ${path} declares no 'live async fn main()'.\n`);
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
 * The file `entry` names, as a path from `environment.cwd` that messages show, and its package's
 * root; or why it names none.
 */
function entryFileOf(
  environment: CliEnvironment,
  entry: string | undefined,
): { readonly path: string; readonly root: string } | Stopped {
  const { cwd } = environment;
  if (entry !== undefined && !isProgramName(entry)) {
    const path = entry.endsWith('.ista') ? entry : `${entry}.ista`;
    return { path, root: packageRootOf(dirname(resolve(cwd, path))) };
  }
  const root = packageRootOf(cwd);
  const read = readManifest(root);
  if (read.kind === 'invalid') {
    reportDiagnostics(diagnose(read.program), environment.writeError);
    return { exit: exitCodes.problems };
  }
  const programs = read.kind === 'read' ? read.value.programs : new Map<string, string>();
  const name = entry ?? defaultProgram;
  const module = programEntryOf(programs, name);
  const id = module === undefined ? undefined : moduleIdOf(module);
  const file = id === undefined ? undefined : fileOfModule(id, { root, cwd, packages: noPackages });
  if (file === undefined) {
    const named = [...programs.keys()];
    environment.writeError(
      `ista: no program is named '${name}'${named.length === 0 ? '' : `; the package's are ${named.join(', ')}`}.\n`,
    );
    return { exit: exitCodes.couldNotRun };
  }
  return { path: relative(cwd, file), root };
}
