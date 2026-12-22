/**
 * What `ista add`, `remove`, `update` and `vendor` share (proposal 18, Commands): edit the root
 * manifest's links if asked, resolve the packages they reach, write the sharing symlinks if asked,
 * then make the lock and `vendor/` match the graph. Each command differs only in the links it
 * changes, the copies it resolves afresh and whether it shares.
 *
 * Every step works in memory and nothing is written until all of them succeed: the edited manifest
 * must read back as a manifest, the graph must resolve, the sharing must hold. Then the manifest,
 * the fetched packages, the lock and the prune are written, so a refused command leaves
 * `package.ista`, the lock and `vendor/` as they were. Sharing is judged on the graph without the
 * sharing symlinks, so every deep copy shows its own version, by every command: a symlink written
 * by hand to an incompatible copy is refused by whichever command meets it first, and the shared
 * graph then follows with nothing more to fetch; the copies a symlink replaces are fetched to be
 * judged, never vendored. Every rename sharing writes is printed, since it renames that copy's
 * functions in running work.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { externHeadsOf } from '../../../../compiler/program/extern-heads.ts';
import { projectPathOf } from '../../../../compiler/program/module-ids.ts';
import { programModule } from '../../../../compiler/program/modules.ts';
import type { Program } from '../../../../compiler/program/program.ts';
import { formatText } from '../../../../formatter/format.ts';
import {
  type CopyPath,
  copyAt,
  isBelow,
  type LinkKey,
  linkKeyOf,
  mountsOf,
} from '../../../../foundation/language/names/package-paths.ts';
import { sourceExtension } from '../../../../foundation/language/names/source-files.ts';
import { applyEdits } from '../../../../foundation/text/edits.ts';
import { type PackageGraph, resolveGraph } from '../../../../packages/graph/graph.ts';
import { lockOf } from '../../../../packages/graph/lock-state.ts';
import { sharingOf, withoutSharing } from '../../../../packages/graph/sharing.ts';
import { packageFolderOf } from '../../../../packages/hash.ts';
import { type Lock, sameSource } from '../../../../packages/lock.ts';
import type { Manifest, Source } from '../../../../packages/manifest.ts';
import { lockText } from '../../../../packages/schema/codec/lock.ts';
import { type LinkChange, linkEdits } from '../../../../packages/schema/manifest-edits.ts';
import {
  lockFileName,
  manifestFileName,
  packageRootOf,
  rootManifest,
} from '../../../../project/package-root.ts';
import { readLock, readManifest } from '../../../../project/packages/manifests.ts';
import { loadProject } from '../../../../project/project.ts';
import { diskFiles, overlaidFiles, type ProjectFiles } from '../../../../project/project-files.ts';
import { findSources } from '../../../../project/sources.ts';
import { type CliEnvironment, type ExitCode, exitCodes } from '../../../command.ts';
import { PackageError, reportingPackageErrors } from './package-error.ts';
import { linksRefusal, type PendingPackage, resolvePackages } from './resolve.ts';
import { pruneVendor, vendorPackage } from './vendor-folders.ts';

/** What one command asks of the packages. */
export interface PackageChange {
  /** The root links to change first, given the manifest as read; a PackageError refuses. */
  readonly links?: (manifest: Manifest) => LinkChange;
  /** The copies whose refs resolve afresh rather than keep their pinned commits. */
  readonly refreshed: (copy: CopyPath) => boolean;
  /** Whether to write the sharing symlinks the graph calls for; those written are judged always. */
  readonly share: boolean;
}

/** The root package as read, or as edited in memory: its folder, manifest, its text and lock. */
interface RootPackage {
  readonly root: string;
  readonly manifest: Manifest;
  /** The program the manifest was read in, whose tree edits go by. */
  readonly program: Program;
  /** Where its texts come from: the disk, with the manifest edited in memory over it. */
  readonly files: ProjectFiles;
  readonly lock: Lock;
}

/** `text` as the key of one mount, such as `ista add` takes; undefined for anything else. */
export function mountKeyOf(text: string): LinkKey | undefined {
  const reading = linkKeyOf(text);
  return reading.kind === 'key' && mountsOf(reading.key).length === 1 ? reading.key : undefined;
}

/** Whether a copy is the one at `key`'s mount or a copy reached through it. */
export function copiesAt(key: LinkKey): (copy: CopyPath) => boolean {
  const at = copyAt(key);
  return (copy) => copy === at || isBelow(copy, at);
}

/** Makes `change`, then the lock and `vendor/` match; the command's exit code. */
export function syncPackages(environment: CliEnvironment, change: PackageChange): ExitCode {
  return reportingPackageErrors(environment, () => {
    const read = rootPackage(environment.cwd);
    const edited =
      change.links === undefined ? read : editedLinks(read, change.links(read.manifest));
    const unshared = withoutSharing(edited.manifest);
    const resolved = resolvePackages({
      ...edited,
      manifest: unshared,
      refreshed: change.refreshed,
      localRepositories: environment.localRepositories,
    });
    const settled = shared(edited, resolved.graph, change.share);
    writeOutcome(environment, {
      read,
      final: settled.root,
      lock: lockOf(settled.graph),
      pending: resolved.pending,
    });
    for (const { from, to } of settled.renamed) {
      environment.writeError(
        `ista: warning: ${from} is shared as ${to} now, which renames its functions.\n`,
      );
    }
    return exitCodes.clean;
  });
}

/** The root package `cwd` lies in; a PackageError when its manifest or lock doesn't read. */
function rootPackage(cwd: string): RootPackage {
  const root = packageRootOf(cwd);
  const manifest = readManifest(root);
  if (manifest.kind === 'none') {
    throw new PackageError(`no ${manifestFileName} here or above; \`ista init\` writes one.`, {
      exitCode: exitCodes.couldNotRun,
    });
  }
  if (manifest.kind === 'invalid') {
    throw new PackageError(`${manifestFileName} has errors.`, { program: manifest.program });
  }
  const lock = readLock(root);
  if (lock.kind === 'invalid') {
    throw new PackageError(`${lockFileName} has errors.`, { program: lock.program });
  }
  return {
    root,
    manifest: manifest.value,
    program: manifest.program,
    files: diskFiles,
    lock: lock.kind === 'read' ? lock.value : new Map(),
  };
}

/** `read` with `change` made to its manifest's links, in memory, read back as a manifest. */
function editedLinks(read: RootPackage, change: LinkChange): RootPackage {
  if (change.add.size === 0 && change.remove.size === 0) {
    return read;
  }
  const { tree } = programModule(read.program, rootManifest);
  const edits = linkEdits(tree, change);
  if (edits.kind === 'byHand') {
    throw new PackageError(`edit ${manifestFileName} by hand: ${edits.reason}.`, {
      exitCode: exitCodes.couldNotRun,
    });
  }
  const text = formatText(applyEdits(tree.source.text, edits.edits));
  const files =
    text === undefined
      ? undefined
      : overlaidFiles(new Map([[join(read.root, manifestFileName), text]]), read.files);
  const reread = files === undefined ? undefined : readManifest(read.root, files);
  if (files === undefined || reread?.kind !== 'read') {
    throw new PackageError(
      `the edited ${manifestFileName} doesn't read back; it is left as it was.`,
      {
        program: reread?.kind === 'invalid' ? reread.program : undefined,
      },
    );
  }
  return {
    ...read,
    manifest: reread.value,
    program: reread.program,
    files,
  };
}

/**
 * `read`'s graph with its sharing symlinks, each judged compatible with the copy it replaces, and
 * with the sharing its unshared graph calls for written too when `writes`: the graph and renames.
 */
function shared(read: RootPackage, unshared: PackageGraph, writes: boolean) {
  const sharing = sharingOf(unshared, read.manifest);
  if (sharing.kind === 'invalid') {
    throw linksRefusal(read, sharing.errors);
  }
  const root = writes ? editedLinks(read, sharingChange(read.manifest, sharing.links)) : read;
  const resolution = resolveGraph(root.manifest, unshared.copies);
  if (resolution.kind !== 'resolved') {
    throw new PackageError(`the shared links no longer resolve; edit ${manifestFileName} by hand.`);
  }
  return { root, graph: resolution.graph, renamed: writes ? sharing.renamed : [] };
}

/** The link change that makes `manifest`'s sharing symlinks `wanted`. */
function sharingChange(manifest: Manifest, wanted: ReadonlyMap<LinkKey, Source>): LinkChange {
  const current = withoutSharing(manifest).links;
  const sharing = [...manifest.links].filter(([key]) => !current.has(key));
  const holds = (links: ReadonlyMap<LinkKey, Source>, key: LinkKey, source: Source) => {
    const written = links.get(key);
    return written !== undefined && sameSource(written, source);
  };
  return {
    remove: new Set(
      sharing.filter(([key, source]) => !holds(wanted, key, source)).map(([key]) => key),
    ),
    add: new Map([...wanted].filter(([key, source]) => !holds(manifest.links, key, source))),
  };
}

/** What a command decided, to write once every step has succeeded. */
interface Outcome {
  /** The root package as it was read, and as it is now. */
  readonly read: RootPackage;
  readonly final: RootPackage;
  readonly lock: Lock;
  readonly pending: readonly PendingPackage[];
}

/** Writes all a command decided: the fetched packages, the lock, the manifest if edited, the prune. */
function writeOutcome(environment: CliEnvironment, { read, final, lock, pending }: Outcome): void {
  const { root } = final;
  const kept = new Set([...lock.values()].map(packageFolderOf));
  const vendored = pending.filter(({ folder }) => kept.has(folder));
  for (const { folder, files } of vendored) {
    vendorPackage(root, folder, files);
  }
  writeIfChanged(join(root, lockFileName), lockText(lock));
  if (final.program !== read.program) {
    writeFileSync(
      join(root, manifestFileName),
      programModule(final.program, rootManifest).tree.source.text,
    );
  }
  const pruned = pruneVendor(root, kept);
  listExterns(
    environment,
    root,
    lock,
    vendored.map(({ folder }) => folder),
  );
  const fetched = [...lock.values()].filter(({ source }) => source.kind === 'git').length;
  environment.write(
    `Locked ${lock.size} package${lock.size === 1 ? '' : 's'}; vendored ${fetched}${pruned.length > 0 ? `, pruned ${pruned.length}` : ''}.\n`,
  );
}

function writeIfChanged(file: string, text: string): void {
  if (!(existsSync(file) && readFileSync(file, 'utf8') === text)) {
    writeFileSync(file, text);
  }
}

/** Lists the extern declarations of each package folder vendored by this command, by its copies. */
function listExterns(
  environment: CliEnvironment,
  root: string,
  lock: Lock,
  folders: readonly string[],
): void {
  for (const folder of folders) {
    const at = join(root, folder);
    // Only the extern declarations are read, no constant's value.
    const { program } = loadProject(at, findSources(at, sourceExtension), {
      root: at,
      sideRunner: undefined,
    });
    const copies = [...lock].flatMap(([copy, locked]) =>
      packageFolderOf(locked) === folder ? [copy] : [],
    );
    const heads = [...program.modules.keys()].flatMap((module) => {
      const path = projectPathOf(module);
      return path === undefined
        ? []
        : externHeadsOf(program, module).map((head) => `  ${path}: ${head}`);
    });
    if (heads.length > 0) {
      environment.write(
        `${copies.join(', ')} declares what its host must provide:\n${heads.join('\n')}\n`,
      );
    }
  }
}
