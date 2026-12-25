/**
 * A project on disk as the apps see it: the program of the package the toolchain runs in, under its
 * root (package-root.ts), the nearest directory holding a manifest, with its dependencies' copies
 * (packages/layout-reading.ts); its sources are found by sources.ts.
 *
 * Every app that compiles (each CLI command, the language server) loads its program here, so they
 * all agree on where sources are and on which loaders apply: the project's files and the std
 * modules, with the prelude (§13.1), and the checks of the manifest and lockfile beside the
 * compiler's. The roots an app names are read with the same file loader its imports use, so "no
 * such file" has one meaning; a root that is the source of one of the toolchain's std modules
 * (toolchain-files.ts) is that std module, its text taken from the disk in place of the shipped one,
 * so a std developer checks and runs what they edited, and the program never holds it twice.
 */

import { join, resolve } from 'node:path';
import { checkerOf } from '../compiler/compile.ts';
import type { ModuleId } from '../compiler/program/module-ids.ts';
import { buildProgram, type LocatedModule, type Program } from '../compiler/program/program.ts';
import type { SideProgramRunner } from '../definition/run/side-programs.ts';
import { lockCheck, manifestCheck } from '../packages/schema/manifest-check.ts';
import { stdBase } from '../stdlib/std-base.ts';
import { type StdModuleName, stdModuleSources } from '../stdlib/std-sources.ts';
import { type StdSources, stdEnvironment, stdModuleOf } from '../stdlib/stdlib-loader.ts';
import {
  fileLoader,
  fileModuleOf,
  locateFile,
  type NoModule,
  type ProjectPlace,
} from './file-loader.ts';
import { manifestFileName, packageRootOf, rootLock, rootManifest } from './package-root.ts';
import { hostFileOf } from './packages/host-files.ts';
import { packageLayoutOf } from './packages/layout-reading.ts';
import { lockfileAt } from './packages/manifests.ts';
import type { PackageLayout } from './packages/package-layout.ts';
import { diskFiles, type ProjectFiles } from './project-files.ts';
import { stdModuleSourcedAt } from './toolchain-files.ts';
import { toolchainVersion } from './toolchain-version.ts';

/** A path an app named that loads no module, as given, and why. */
export interface Unloadable {
  readonly path: string;
  readonly reason: NoModule;
}

/**
 * A module an app named by its file. The file is where its text is, which its module doesn't say:
 * a std module's source is `std:<name>` whatever file of the toolchain was read for it.
 */
export interface NamedModule {
  readonly id: ModuleId;
  readonly file: string;
}

export interface Project {
  /** Where its files are, its packages' copies included. */
  readonly place: ProjectPlace;
  /** The program of the modules named, the package's manifest and lockfile beside them. */
  readonly program: Program;
  /** The modules the given paths load, in their order, each once, with the file it was read from. */
  readonly named: readonly NamedModule[];
  /** The given paths that load no module. */
  readonly unloadable: readonly Unloadable[];
}

export interface ProjectOptions {
  /** The package root, `/pkg`: by default, that of the package `cwd` lies in (package-root.ts). */
  readonly root?: string;
  /** Where the project's texts come from: the disk, unless an editor lays its documents over it. */
  readonly files?: ProjectFiles;
  /** Std module sources in place of the shipped ones, for the loader and the roles alike. */
  readonly std?: StdSources;
  /** The program last loaded, whose unchanged trees the new one reuses, an editor's snapshot; by default the std's (`stdBase`). */
  readonly previous?: Program | undefined;
  /** Roots no file holds, such as an editor's unsaved buffers, loaded beside the paths. */
  readonly buffers?: readonly LocatedModule[];
  /**
   * The packages `files` lay out (packages/layout-reading.ts), where the app has read them already,
   * as an editor does to place its open documents; read from `files` by default.
   */
  readonly packages?: PackageLayout;
  /**
   * What runs the code its build runs as it compiles (compiler/program `Program.sideRunner`): each
   * caller's to say, so none reports a constant's call as unrun by forgetting it; undefined where
   * nothing it reads of the program needs a constant's value.
   */
  readonly sideRunner: SideProgramRunner | undefined;
}

/**
 * The program rooted at the files at `paths`, from `cwd`, with the std modules and the package's
 * dependencies (packages/layout-reading.ts), and the checks of the package's manifest and lockfile
 * beside the compiler's (packages/schema/manifest-check.ts). The manifest and the lockfile are
 * roots wherever they exist, so every app reports what is wrong with the packages, a stale lock
 * included, whichever modules it names.
 */
export function loadProject(
  cwd: string,
  paths: readonly string[],
  {
    files = diskFiles,
    root,
    std,
    previous = stdBase(),
    buffers = [],
    packages: given,
    sideRunner,
  }: ProjectOptions,
): Project {
  const packageRoot = root ?? packageRootOf(cwd, files);
  const packages = given ?? packageLayoutOf(packageRoot, files);
  const place = { root: packageRoot, cwd: resolve(cwd), packages };
  const loader = fileLoader(place, files);
  const named = paths.map((path) => {
    const file = resolve(cwd, path);
    return {
      path,
      file,
      stdName: files.isFile(file) ? stdModuleSourcedAt(file, files) : undefined,
    };
  });
  const stdSources = { ...(std ?? stdModuleSources), ...stdSourcesAmong(named, files) };
  const roots = named.map(({ path, file, stdName }) => ({
    path,
    file,
    found:
      stdName === undefined ? fileModuleOf(file, place, files) : stdModuleOf(stdName, stdSources),
  }));
  const manifest = locateFile(join(packageRoot, manifestFileName), place, files);
  const lockfile = lockfileAt(packageRoot, files);
  const program = buildProgram(
    {
      roots: [
        ...roots.flatMap(({ found }) => (typeof found === 'string' ? [] : [found])),
        ...(manifest === undefined ? [] : [manifest]),
        ...(lockfile === undefined ? [] : [lockfile]),
        ...buffers,
      ],
      ...stdEnvironment([loader], stdSources),
      constantChecks: [
        manifestCheck(rootManifest, toolchainVersion(), {
          isModule: (path) => loader(path, rootManifest) !== undefined,
          noHostAt: noHostIn(place, files),
          links: packages.problems,
        }),
        lockCheck(rootLock),
      ],
      dataModules: [rootManifest, rootLock],
      mounts: packages.mounts,
      packages: packages.identities,
      sideRunner,
    },
    previous,
  );
  const unloadable = roots.flatMap(({ path, found }) =>
    typeof found === 'string' ? [{ path, reason: found }] : [],
  );
  return {
    place,
    program,
    named: namedOnce(roots),
    unloadable,
  };
}

/** The modules `roots` loaded, each once: two paths to one std source name one module. */
function namedOnce(
  roots: readonly { readonly file: string; readonly found: LocatedModule | NoModule }[],
): readonly NamedModule[] {
  const loaded = roots.flatMap(({ file, found }) =>
    typeof found === 'string' ? [] : [{ id: found.id, file }],
  );
  return loaded.filter(({ id }, index) => loaded.findIndex((each) => each.id === id) === index);
}

/**
 * Why the project at `place` has no host at a path its manifest names, if so; undefined where its
 * packages didn't resolve, which say so themselves and hold no host to find.
 */
function noHostIn(place: ProjectPlace, files: ProjectFiles) {
  if (place.packages.problems.length > 0) {
    return;
  }
  return (path: string) => {
    const host = hostFileOf(path, place, files);
    return typeof host === 'string' ? host : undefined;
  };
}

/**
 * The project `loadProject` gives, its check starting from that of the program `checked`: both
 * halves of starting from a program, whose trees alone it would otherwise reuse. For a process
 * checking many projects sharing modules; `checked` may be started from again.
 */
export function loadProjectAfter(
  checked: Program | undefined,
  cwd: string,
  paths: readonly string[],
  options: Omit<ProjectOptions, 'previous'>,
): Project {
  const project = loadProject(cwd, paths, { ...options, previous: checked });
  checkerOf(project.program, { previous: checked, tentative: true });
  return project;
}

/**
 * The texts of the std sources among the `named` files, by their modules' names: each that exists,
 * as a missing one is reported as any file is.
 */
function stdSourcesAmong(
  named: readonly { readonly file: string; readonly stdName: StdModuleName | undefined }[],
  files: ProjectFiles,
): StdSources {
  return Object.fromEntries(
    named.flatMap(({ file, stdName }) =>
      stdName === undefined ? [] : [[stdName, files.read(file)]],
    ),
  );
}
