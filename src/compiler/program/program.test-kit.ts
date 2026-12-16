/**
 * Programs over in-memory modules, for the tests of every phase that starts from a program.
 *
 * Each source is a project module at its key, `/pkg/<key>`, which imports name in the toolchain's
 * one path syntax (foundation/language/names/import-paths.ts), as a project's files do: `/pkg/b`,
 * or `./b` beside it. Each source is labelled with its key, so diagnostics and assertions read as
 * the files they come from.
 */

import { isTestModulePath } from '../../foundation/language/well-known/testing.ts';
import type { Span } from '../../foundation/text/span.ts';
import { stdLiterals } from '../../stdlib/std-literals.ts';
import { projectImports } from '../../stdlib/stdlib-loader.ts';
import { type AnchoredSpan, spanIn } from '../syntax/tree/positions.ts';
import { importedModuleId, type ModuleId, projectModuleId } from './module-ids.ts';
import { isStdModule, programModule } from './modules.ts';
import {
  buildProgram,
  type LocatedModule,
  type ModuleLoader,
  type Program,
  type ProgramModule,
  type ProgramOptions,
} from './program.ts';

export type Files = Readonly<Record<string, string>>;

/** The id of the in-memory module `key`. */
export function idOf(key: string): ModuleId {
  return projectModuleId(key);
}

/** A loader serving `files`, each the project module at its key. */
export function memoryLoader(files: Files): ModuleLoader {
  const modules = new Map<string, LocatedModule>(
    Object.entries(files).map(([key, text]) => [
      idOf(key),
      {
        id: idOf(key),
        label: key,
        isTest: isTestModulePath(key),
        read: () => text,
      },
    ]),
  );
  // A path names a file with `.ista` implied (§13.1), so `./a.test` finds a key `a.test.ista`.
  return (path, importer) => {
    const id = importedModuleId(path, importer);
    return id === undefined ? undefined : (modules.get(id) ?? modules.get(`${id}.ista`));
  };
}

export interface ProgramOfOptions {
  /** The keys to start from; the first file by default. */
  readonly roots?: readonly string[] | undefined;
  /** The snapshot whose unchanged trees the new one reuses. */
  readonly previous?: Program | undefined;
  readonly roles?: ProgramOptions['roles'];
  readonly stdLiterals?: ProgramOptions['stdLiterals'];
  /** Loaders asked after the in-memory one, such as the std modules'. */
  readonly loaders?: readonly ModuleLoader[] | undefined;
}

/** The program over `files`, loaded from `roots`. */
export function programOf(
  files: Files,
  {
    roots = Object.keys(files).slice(0, 1),
    previous,
    roles,
    stdLiterals: literals = stdLiterals,
    loaders = [],
  }: ProgramOfOptions = {},
): Program {
  const load = memoryLoader(files);
  const located = roots.flatMap((key) => load(idOf(key), idOf(key)) ?? []);
  return buildProgram(
    {
      stdLiterals: literals,
      roots: located,
      loaders: [projectImports(load), ...loaders],
      ...(roles === undefined ? {} : { roles }),
    },
    previous,
  );
}

/** The loaded module `key`; throws when the program didn't load it. */
export function moduleAt(program: Program, key: string): ProgramModule {
  const module = program.modules.get(idOf(key));
  if (module === undefined) {
    throw new Error(`${key} is not in the program`);
  }
  return module;
}

/** The modules of `program` a test owns: all but the std modules. */
export function ownModules(program: Program): readonly ModuleId[] {
  return [...program.modules.keys()].filter((id) => !isStdModule(program, id));
}

/** Where `node`, a node of `module`, stands in that module's text. */
export function textSpanOf(
  program: Program,
  module: ModuleId,
  node: { readonly span: AnchoredSpan },
): Span {
  return spanIn(programModule(program, module).tree, node.span);
}

/** The keys of the loaded modules, in load order. */
export function loadedPaths(program: Program): readonly string[] {
  return [...program.modules.values()].map((module) => module.tree.source.path);
}
