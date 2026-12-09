/**
 * The program a command runs or builds (§17.1, proposal 18): the one rooted at the entry module,
 * compiled once it checks clean, which needs a `live async fn main()` there, of every start or
 * only those named (`ista build --start`). An entry is
 * named as a program of the package the toolchain runs in (its manifest's `programs`, `main` by
 * default), or as a file's path, `.ista` implied, whose package is the nearest manifest above it.
 * Diagnostics, warnings included, go to the error stream as `check` renders them; what stopped it is
 * an exit code.
 */

import { dirname, relative, resolve } from 'node:path';
import { compileProgram, diagnose } from '../compiler/compile.ts';
import { moduleIdOf } from '../compiler/program/module-ids.ts';
import type { Definition } from '../definition/tables/index.ts';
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

/**
 * The Definition of the program `entry` names (the default program when it names none), of only
 * the starts `starts` names when given, or the exit code for why there is none.
 */
export function compiledEntry(
  environment: CliEnvironment,
  entry: string | undefined,
  starts?: readonly string[],
): { readonly definition: Definition } | Stopped {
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
  reportDiagnostics(diagnose(program), environment.writeError);
  const compilation = compileProgram(program, root, starts);
  switch (compilation.kind) {
    case 'failed':
      return { exit: exitCodes.problems };
    case 'noMain':
      environment.writeError(`ista: ${located.path} declares no 'live async fn main()'.\n`);
      return { exit: exitCodes.problems };
    case 'unstartable':
      for (const name of compilation.names) {
        environment.writeError(
          `ista: ${located.path} has no function a host may start named '${name}'.\n`,
        );
      }
      return { exit: exitCodes.problems };
    case 'compiled':
      return { definition: compilation.definition };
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
