/**
 * A vendored package's content hash and its folder (proposal 18, Vendoring). The hash frames each
 * file as its path, a NUL, its length in decimal, a NUL and its bytes, so no two file sets share a
 * byte stream: a path can't hold a NUL, and the length says where the bytes end. Files go in byte
 * order of their UTF-8 paths, which no platform's collation changes. The folder is derived from
 * the lock entry, never stored, and is safe to join under `vendor/`: a package name holds no
 * climb.
 */

import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import type { Locked, PinnedGit } from './lock.ts';

/** One vendored file: its `/`-separated path in the package, and its bytes as committed. */
export interface PackageFile {
  readonly path: string;
  readonly bytes: Uint8Array;
}

const separator = new Uint8Array([0]);

/** How much of the hash a vendor folder's name shows: enough to keep forks apart. */
const folderHashLength = 8;

/** The content hash of a package's files, as lowercase hex. */
export function contentHash(files: Iterable<PackageFile>): string {
  const framed = [...files]
    .map((file) => ({ path: utf8ToBytes(file.path), bytes: file.bytes }))
    .toSorted((a, b) => compareBytes(a.path, b.path));
  const hash = sha256.create();
  for (const { path, bytes } of framed) {
    hash.update(path).update(separator);
    hash.update(utf8ToBytes(String(bytes.length))).update(separator);
    hash.update(bytes);
  }
  return bytesToHex(hash.digest());
}

/** The folder of a root package that holds its vendored packages. */
export const vendorFolderName = 'vendor';

/**
 * The folder under the root a locked copy's files lie in: a fetched copy's in `vendor/`, named by
 * its entry; a root's own `Path` package's where it lies.
 */
export function packageFolderOf(entry: Locked): string {
  return entry.source.kind === 'git'
    ? vendorFolderOf(entry.name, entry.version, entry.source)
    : entry.source.dir;
}

function vendorFolderOf(name: string, version: string, source: PinnedGit): string {
  return `${vendorFolderName}/${name}@${version}-${source.hash.slice(0, folderHashLength)}`;
}

function compareBytes(first: Uint8Array, second: Uint8Array): number {
  const length = Math.min(first.length, second.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (first[index] ?? 0) - (second[index] ?? 0);
    if (difference !== 0) {
      return difference;
    }
  }
  return first.length - second.length;
}
