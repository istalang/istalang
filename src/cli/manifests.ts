/**
 * A package's manifest and the root's lockfile as an app takes them (proposal 18): each file
 * compiled with the std modules, its one constant read and decoded by the checks of
 * packages/schema/manifest-check.ts, through compile.ts's `constantReadingOf`. A file with problems
 * gives the program it was read from, whose diagnostics say what they are. The lockfile is no
 * module of the package (../project/file-loader.ts), so it is loaded as a root of its own under its
 * id.
 */

import { join } from 'node:path';
import { constantReadingOf, diagnoseModule } from '../compiler/compile.ts';
import type { Program } from '../compiler/program/program.ts';
import { isError } from '../foundation/diagnostics/diagnostic.ts';
import type { Lock } from '../packages/lock.ts';
import type { Manifest } from '../packages/manifest.ts';
import {
  lockConstant,
  lockOfReading,
  manifestConstant,
  manifestOfReading,
} from '../packages/schema/manifest-check.ts';
import { lockFileName, manifestFileName } from '../project/package-root.ts';
import { loadProject, rootLock, rootManifest } from '../project/project.ts';
import { diskFiles, type ProjectFiles } from '../project/project-files.ts';
import { toolchainVersion } from '../project/toolchain-version.ts';

/** A file of the schema: none written, decoded, or with problems its program's diagnostics state. */
export type SchemaRead<Value> =
  | { readonly kind: 'none' }
  | { readonly kind: 'read'; readonly value: Value; readonly program: Program }
  | { readonly kind: 'invalid'; readonly program: Program };

/** The manifest of the package at `root`. */
export function readManifest(root: string, files: ProjectFiles = diskFiles): SchemaRead<Manifest> {
  const file = join(root, manifestFileName);
  if (!files.isFile(file)) {
    return { kind: 'none' };
  }
  const { program } = loadProject(root, [file], { root, files });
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
  const file = join(root, lockFileName);
  if (!files.isFile(file)) {
    return { kind: 'none' };
  }
  const lockfile = { id: rootLock, label: lockFileName, read: () => files.read(file) };
  const { program } = loadProject(root, [], { root, files, buffers: [lockfile] });
  return readOf(program, lockOfReading(constantReadingOf(program, rootLock, lockConstant)));
}

function readOf<Value>(program: Program, value: Value | undefined): SchemaRead<Value> {
  return value === undefined ? { kind: 'invalid', program } : { kind: 'read', value, program };
}
