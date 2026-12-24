/**
 * Loads std modules (§19.2) by their paths under `/std`, such as `'/std/time'`, or by a relative
 * path written in a std module, from the list of std module sources (std-sources.ts), which holds
 * no natives: compiling a program needs none.
 *
 * A std module's id is its path, `/std/<name>`, under a root no project file has, so a std module
 * can never be confused with a project file. Its id marks it as shipped with the toolchain, so its
 * externs need no host.
 *
 * Language roles supply the prelude, the primitive homes, and the std declarations that syntax,
 * codecs, lifetimes and testing require. An ordinary module sees their public names through
 * imports, prelude exports and argument-dependent lookup (§13.1).
 *
 * Tests lay sources of their own over the shipped ones. The loader then answers only theirs, while
 * each role still loads, from theirs when they give its module and from the shipped one otherwise:
 * a program can't be built without its prelude.
 */

import {
  importedModuleId,
  isStdModuleId,
  type ModuleId,
  stdModuleId,
  stdNameOf,
} from '../compiler/program/module-ids.ts';
import { isInternalModule } from '../compiler/program/modules.ts';
import {
  buildProgram,
  type LocatedModule,
  type ModuleLoader,
  type Program,
  type ProgramOptions,
} from '../compiler/program/program.ts';
import { type LanguageModule, languageModules } from '../foundation/language/well-known/index.ts';
import { stdScheme } from '../foundation/language/well-known/std-paths.ts';
import { stdLiterals } from './std-literals.ts';
import { type StdModuleName, stdModuleSources } from './std-sources.ts';

/** Std module sources by name. */
export type StdSources = Readonly<Record<string, string>>;

/** The prelude, as a module for the program to load (§13.1). */
export function preludeModule(): LocatedModule {
  return stdModuleOf(languageModules.prelude, stdModuleSources);
}

/** The std modules a program is handed by role, as every app hands them (§3.1, §13.1). */
export function stdRoles(
  sources: StdSources = stdModuleSources,
): Readonly<Record<LanguageModule, LocatedModule>> {
  return Object.fromEntries(
    Object.values(languageModules).map((role) => [role, stdModuleOf(role, sources)]),
  ) as Record<LanguageModule, LocatedModule>;
}

/** A shipped module's imports resolve within the standard library, never in a project. */
export function projectImports(load: ModuleLoader): ModuleLoader {
  return (path, importer) => (isStdModuleId(importer) ? undefined : load(path, importer));
}

/** Standard sources, role identities and literal semantics delivered together to every app. */
export function stdEnvironment(
  projectLoaders: readonly ModuleLoader[] = [],
  sources: StdSources = stdModuleSources,
): Pick<ProgramOptions, 'loaders' | 'roles' | 'stdLiterals'> {
  return {
    loaders: [...projectLoaders.map(projectImports), stdlibLoader(sources)],
    roles: stdRoles(sources),
    stdLiterals,
  };
}

/** A program of the std modules every program loads and nothing else, parsed anew. */
export function stdAlone(): Program {
  return buildProgram({ roots: [], ...stdEnvironment() });
}

let parsedStd: Program | undefined;

/**
 * `stdAlone`, parsed once per process: the `previous` of a program with none of its own, whose std
 * trees it shares. A process builds several, a package's manifest, its lockfile and its modules.
 */
export function stdBase(): Program {
  parsedStd ??= stdAlone();
  return parsedStd;
}

/** The loader of the std modules in `sources`. */
export function stdlibLoader(sources: StdSources = stdModuleSources): ModuleLoader {
  const texts = importableSources(sources);
  return (path, importer) => {
    const id = importedModuleId(path, importer);
    const name = id === undefined ? undefined : stdNameOf(id);
    if (name === undefined) {
      return;
    }
    const text = texts.get(name);
    return text === undefined ? undefined : located(name, text);
  };
}

/** The names of the shipped std modules an import may name, which an editor offers as paths. */
export const importableStdModules: readonly string[] = [
  ...importableSources(stdModuleSources).keys(),
];

/** The paths of the std modules a program may use: all but the internal, the prelude included. */
export const publicStdModules: readonly string[] = Object.keys(stdModuleSources)
  .map(stdModuleId)
  .filter((id) => !isInternalModule(id));

/** The modules of `sources` an import may name: all but the prelude, which no import names. */
function importableSources(sources: StdSources): ReadonlyMap<string, string> {
  const texts = new Map(Object.entries(sources));
  texts.delete(languageModules.prelude);
  return texts;
}

/** The std module `name` (a role's module bears the role's name): from `sources`, or shipped. */
export function stdModuleOf(name: StdModuleName, sources: StdSources): LocatedModule {
  return located(name, sources[name] ?? stdModuleSources[name]);
}

/** The shipped source of the std module `id`; undefined for an id that names none. */
export function stdSourceOf(id: ModuleId): string | undefined {
  const name = stdNameOf(id);
  return name === undefined ? undefined : shippedSources.get(name);
}

const shippedSources: ReadonlyMap<string, string> = new Map(Object.entries(stdModuleSources));

function located(name: string, text: string): LocatedModule {
  const id = stdModuleId(name);
  return { id, label: `${stdScheme}:${name}`, read: () => text };
}
