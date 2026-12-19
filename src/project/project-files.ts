/**
 * Where a project's texts come from: the disk, or an editor's open documents laid over it.
 *
 * The file loader owns the toolchain's path syntax (file-loader.ts); this seam only says whether a
 * file is there, what it holds and where the disk keeps it, so open documents are served by the same
 * loader, under the same ids and names, as the files they stand for. An open document counts as a
 * file even before it is saved, so a new module can be imported while it is being written; where the
 * disk keeps it is the disk's alone to say, so an unsaved one is kept nowhere.
 */

import { readFileSync, realpathSync, type Stats, statSync } from 'node:fs';
import { sep } from 'node:path';
import { isSystemError } from './errno.ts';

/** The files of a project, by absolute path. */
export interface ProjectFiles {
  readonly isFile: (path: string) => boolean;
  /** The text of the file at `path`; the system refusing it throws, for the app to report. */
  readonly read: (path: string) => string;
  /**
   * The path of the file at `path` as the system resolves it, through links and in the case the
   * disk spells it; undefined where the disk holds nothing there.
   */
  readonly resolvedPath: (path: string) => string | undefined;
}

/** The files on disk. */
export const diskFiles: ProjectFiles = {
  isFile: (path) => statOnDisk(path)?.isFile() ?? false,
  read: (path) => readFileSync(path, 'utf8'),
  resolvedPath: resolvedOnDisk,
};

/**
 * Where the disk keeps `path`, through links; `undefined` for nothing there, as `statOnDisk` reads
 * it. Any other error is the system refusing, and propagates.
 */
function resolvedOnDisk(path: string): string | undefined {
  try {
    return realpathSync.native(path);
  } catch (error) {
    if (isNothingThere(error)) {
      return undefined;
    }
    throw error;
  }
}

/** Whether `error` says a path names nothing: no entry, or a path through something no directory. */
function isNothingThere(error: unknown): boolean {
  return isSystemError(error) && (error.code === 'ENOENT' || error.code === 'ENOTDIR');
}

/**
 * What is at `path` on disk, through links; `undefined` for nothing, which a path through something
 * that isn't a directory names too. Any other error is the system refusing, and propagates.
 */
function statOnDisk(path: string): Stats | undefined {
  try {
    return statSync(path, { throwIfNoEntry: false });
  } catch (error) {
    if (isNothingThere(error)) {
      return undefined;
    }
    throw error;
  }
}

/**
 * How old a path's mtime must be for what was read from it to be kept: the coarsest file system
 * timestamp (FAT's two seconds). A change in the same tick as one made just before the reading would
 * keep the mtime the reading saw, and go unseen.
 */
const settledMilliseconds = 2000;

/** What `compute` read from disk: its value, and every path that value depends on. */
export interface DiskReading<Value> {
  readonly value: Value;
  readonly paths: readonly string[];
}

/**
 * Values computed from what is on disk, by key, each kept while every path it read keeps the stat it
 * had, for a reader asking again and again, as an editor's build does at every keystroke. An entry
 * is kept only once every path's mtime is settled, so a change in the same timestamp tick can't
 * hide behind it; a path gone is never settled. The `limit` most recently read entries are kept.
 */
export class DiskReadings<Value> {
  readonly #limit: number;
  readonly #kept = new Map<
    string,
    { readonly value: Value; readonly stamps: ReadonlyMap<string, string> }
  >();

  constructor(limit: number) {
    this.#limit = limit;
  }

  /** The value of `key`: the one kept while it holds, else `compute`'s, kept if settled. */
  read(key: string, compute: () => DiskReading<Value>): Value {
    const kept = this.#kept.get(key);
    this.#kept.delete(key);
    if (
      kept !== undefined &&
      [...kept.stamps].every(([path, stamp]) => stampOf(statOnDisk(path)) === stamp)
    ) {
      this.#kept.set(key, kept);
      return kept.value;
    }
    const startedAt = Date.now();
    const { value, paths } = compute();
    const stats = paths.map((path) => [path, statOnDisk(path)] as const);
    const settled = stats.every(
      ([, stat]) => stat !== undefined && stat.mtimeMs < startedAt - settledMilliseconds,
    );
    if (settled) {
      const stamps = new Map(stats.map(([path, stat]) => [path, stampOf(stat)]));
      this.#kept.set(key, { value, stamps });
      const [oldest] = this.#kept.keys();
      if (this.#kept.size > this.#limit && oldest !== undefined) {
        this.#kept.delete(oldest);
      }
    }
    return value;
  }
}

/**
 * What tells a path's change in its stat: its inode, size, mtime and ctime, so a write setting its
 * mtime back still shows; none for nothing there.
 */
function stampOf(stat: Stats | undefined): string {
  return stat === undefined ? 'none' : `${stat.ino} ${stat.size} ${stat.mtimeMs} ${stat.ctimeMs}`;
}

/** `files`, with the texts in `open`, by absolute path, in place of theirs or beside them. */
export function overlaidFiles(
  open: ReadonlyMap<string, string>,
  files: ProjectFiles = diskFiles,
): ProjectFiles {
  return {
    isFile: (path) => open.has(path) || files.isFile(path),
    read: (path) => open.get(path) ?? files.read(path),
    resolvedPath: files.resolvedPath,
  };
}

/** A relative path written with `/`, as module ids and package files are, whatever the platform's separator. */
export function slashedPath(path: string): string {
  return path.split(sep).join('/');
}
