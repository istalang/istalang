/**
 * A package's manifest and the root's lockfile as every app takes them (proposal 18): each file
 * compiled with the std modules alone, its one constant read and decoded by the checks of
 * packages/schema/manifest-check.ts, through compile.ts's `constantReadingOf`. A file with problems
 * gives the program it was read from, whose diagnostics say what they are.
 *
 * - A manifest imports only from `/std`, so it is read in a program of its own, with no packages:
 *   reading the root's manifest is how the project's packages are found (layout-reading.ts), and a
 *   dependency's is read in its vendored folder the same way.
 * - The lockfile is no module of the package (../file-loader.ts), so it is loaded as a root of its
 *   own under its id.
 * - What resolving the packages reads (`declaredManifest`, `declaredLock`) is each file's value
 *   alone, which its text decides, so it is kept by text: an editor resolving the packages at every
 *   keystroke compiles a manifest once per edit of it. What an app reports (`readManifest`) checks
 *   against the disk too (a program's entry), so it is read afresh.
 */

import { join } from 'node:path';
import { LRUCache } from 'lru-cache';
import { constantReadingOf, diagnoseModule } from '../../compiler/compile.ts';
import type { ConstantCheck } from '../../compiler/program/constant-checks.ts';
import {
  buildProgram,
  type LocatedModule,
  type ModuleLoader,
  type Program,
} from '../../compiler/program/program.ts';
import { isError } from '../../foundation/diagnostics/diagnostic.ts';
import type { Lock } from '../../packages/lock.ts';
import type { Manifest } from '../../packages/manifest.ts';
import { lockConstant } from '../../packages/schema/codec/lock.ts';
import { manifestConstant } from '../../packages/schema/codec/manifest.ts';
import type { Problem } from '../../packages/schema/data-decoding.ts';
import {
  lockCheck,
  lockOfReading,
  manifestCheck,
  manifestOfReading,
  type SchemaValue,
} from '../../packages/schema/manifest-check.ts';
import { stdBase } from '../../stdlib/std-base.ts';
import { stdEnvironment } from '../../stdlib/stdlib-loader.ts';
import { fileLoader, locateFile } from '../file-loader.ts';
import { lockFileName, manifestFileName, rootLock, rootManifest } from '../package-root.ts';
import { diskFiles, type ProjectFiles } from '../project-files.ts';
import { toolchainVersion } from '../toolchain-version.ts';
import { noPackages } from './package-layout.ts';

/** A file of the schema: none written, decoded, or with problems its program's diagnostics state. */
export type SchemaRead<Value> =
  | { readonly kind: 'none' }
  | { readonly kind: 'read'; readonly value: Value; readonly program: Program }
  | { readonly kind: 'invalid'; readonly program: Program };

/**
 * The manifest of the package at `root`, with `links`, what resolving its links found wrong,
 * reported among its own problems.
 */
export function readManifest(
  root: string,
  files: ProjectFiles = diskFiles,
  links: readonly Problem[] = [],
): SchemaRead<Manifest> {
  const file = join(root, manifestFileName);
  const place = { root, cwd: root, packages: noPackages };
  const manifest = files.isFile(file) ? locateFile(file, place, files) : undefined;
  if (manifest === undefined) {
    return { kind: 'none' };
  }
  const loader = fileLoader(place, files);
  const program = schemaProgram(manifest, loader, [
    manifestCheck(rootManifest, toolchainVersion(), {
      isModule: (path) => loader(path, rootManifest) !== undefined,
      links,
    }),
  ]);
  if (diagnoseModule(program, rootManifest).diagnostics.some(isError)) {
    return { kind: 'invalid', program };
  }
  return readOf(
    program,
    manifestOfReading(
      constantReadingOf(program, rootManifest, manifestConstant),
      toolchainVersion(),
    ),
  );
}

/** The lockfile of the root package at `root`. */
export function readLock(root: string, files: ProjectFiles = diskFiles): SchemaRead<Lock> {
  const lockfile = lockfileAt(root, files);
  if (lockfile === undefined) {
    return { kind: 'none' };
  }
  const program = schemaProgram(
    lockfile,
    fileLoader({ root, cwd: root, packages: noPackages }, files),
    [lockCheck(rootLock)],
  );
  return readOf(program, lockOfReading(constantReadingOf(program, rootLock, lockConstant)));
}

/** The root's lockfile as the module it is read as, when there is one. */
export function lockfileAt(
  root: string,
  files: ProjectFiles = diskFiles,
): LocatedModule | undefined {
  const file = join(root, lockFileName);
  return files.isFile(file)
    ? { id: rootLock, label: lockFileName, read: () => files.read(file) }
    : undefined;
}

/**
 * The program of one file of the schema, read as data, with no packages: the std modules, and its own package's
 * files, so an import of one is reported as no std module's (6010).
 */
function schemaProgram(
  module: LocatedModule,
  loader: ModuleLoader,
  constantChecks: readonly ConstantCheck[],
): Program {
  return buildProgram(
    {
      roots: [module],
      ...stdEnvironment([loader]),
      constantChecks,
      dataModules: [module.id],
    },
    stdBase(),
  );
}

/**
 * The readings by file and text, for the few schema files a project resolves through: each holds
 * its program, which says why a file doesn't read.
 */
const declared = new LRUCache<string, SchemaRead<Manifest | Lock>>({ max: 64 });

/** How `module`'s constant `constant` reads by `decode`, kept by the module's text. */
function declaredValue<Value extends Manifest | Lock>(
  module: LocatedModule,
  loader: ModuleLoader,
  constant: string,
  decode: (reading: ReturnType<typeof constantReadingOf>) => SchemaValue<Value>,
): SchemaRead<Value> {
  const key = `${module.id}\0${module.label}\0${module.read()}`;
  const kept = declared.get(key);
  if (kept !== undefined) {
    return kept as SchemaRead<Value>;
  }
  const program = schemaProgram(module, loader, []);
  const read = readOf(program, decode(constantReadingOf(program, module.id, constant)));
  declared.set(key, read);
  return read;
}

/** The manifest the package at `root` declares, as resolving packages reads it, by its value alone. */
export function declaredManifest(
  root: string,
  files: ProjectFiles = diskFiles,
): SchemaRead<Manifest> {
  const place = { root, cwd: root, packages: noPackages };
  const file = join(root, manifestFileName);
  const manifest = files.isFile(file) ? locateFile(file, place, files) : undefined;
  return manifest === undefined
    ? { kind: 'none' }
    : declaredValue(manifest, fileLoader(place, files), manifestConstant, (reading) =>
        manifestOfReading(reading, toolchainVersion()),
      );
}

/** The lock the root package at `root` declares, as resolving packages reads it. */
export function declaredLock(root: string, files: ProjectFiles = diskFiles): SchemaRead<Lock> {
  const lockfile = lockfileAt(root, files);
  return lockfile === undefined
    ? { kind: 'none' }
    : declaredValue(
        lockfile,
        fileLoader({ root, cwd: root, packages: noPackages }, files),
        lockConstant,
        lockOfReading,
      );
}

/** Why the file read as `read` doesn't read: its first error, as its program reports it. */
export function whyUnread(read: Extract<SchemaRead<unknown>, { kind: 'invalid' }>): string {
  const [module] = read.program.roots;
  const error =
    module === undefined
      ? undefined
      : diagnoseModule(read.program, module).diagnostics.find(isError);
  return error?.message ?? 'it declares no value the schema reads';
}

function readOf<Value>(program: Program, value: SchemaValue<Value>): SchemaRead<Value> {
  return value.kind === 'decoded'
    ? { kind: 'read', value: value.value, program }
    : { kind: 'invalid', program };
}
