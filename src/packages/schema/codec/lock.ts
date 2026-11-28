/**
 * The lockfile's values (proposal 18, `package-lock.ista`): a `Lock`, its `Locked` entries and their
 * `Pinned` sources, each read from the lock's data and written back side by side, so the schema's
 * lock has one TypeScript home. A pin names a full commit and a content hash, so it never moves;
 * entries are written in the order of their copy paths' code units, so a lock written again for an
 * unchanged resolution is the same text (`lockText`).
 */

import {
  type CopyPath,
  copyAt,
  linkKeyOf,
} from '../../../foundation/language/names/package-paths.ts';
import type { ConstantData, DataPath } from '../../../foundation/language/values/constant-data.ts';
import { compareOrdered } from '../../../foundation/language/values/order.ts';
import { repositoryFolderOf } from '../../folders.ts';
import { isFullCommit, type Lock, type Locked, type Pinned } from '../../lock.ts';
import { type PackageName, packageNameOf, type Version, versionOf } from '../../manifest.ts';
import { checked, type Decoded, Decoding } from '../data-decoding.ts';
import { packageDiagnostics } from '../diagnostics.ts';
import { schemaModuleText, type WrittenValue, writtenString } from '../schema-text.ts';
import { localFolderOf } from './source.ts';

/** The constant a lockfile exports. */
export const lockConstant = 'lock';

/** The lock the `const lock` data states. */
export function decodeLock(data: ConstantData): Decoded<Lock> {
  const decoding = new Decoding();
  const fields = decoding.fields(data, [], 'a Lock');
  if (fields === undefined) {
    return decoding.decoded<Lock>(undefined);
  }
  const entries = decoding
    .entries(fields.data('packages'), fields.pathOf('packages'))
    .flatMap(({ key, value, path, keyPath }) => {
      const copy = copyPathAt(decoding, key, keyPath);
      const locked = lockedOf(decoding, value, path);
      return copy === undefined || locked === undefined ? [] : [[copy, locked] as const];
    });
  return decoding.decoded(new Map(entries));
}

/** The source of the lockfile stating `lock`, formatted. */
export function lockText(lock: Lock): string {
  const entries = [...lock]
    .sort(([first], [second]) => compareOrdered(first, second))
    .map(([copy, locked]) => [copy, lockedValue(locked)] as const);
  return schemaModuleText(lockConstant, {
    kind: 'struct',
    type: 'Lock',
    fields: [['packages', { kind: 'map', entries }]],
  });
}

function copyPathAt(decoding: Decoding, text: string, path: DataPath): CopyPath | undefined {
  const reading = linkKeyOf(text);
  return reading.kind === 'key'
    ? copyAt(reading.key)
    : decoding.report(path, (span) => packageDiagnostics.invalidCopyPath(span, text));
}

function lockedOf(decoding: Decoding, data: ConstantData, path: DataPath): Locked | undefined {
  const fields = decoding.fields(data, path, 'a Locked');
  if (fields === undefined) {
    return undefined;
  }
  const name: PackageName | undefined = checked(
    fields,
    'name',
    packageNameOf,
    packageDiagnostics.invalidName,
  );
  const version: Version | undefined = checked(
    fields,
    'version',
    versionOf,
    packageDiagnostics.invalidVersion,
  );
  const sourceData = fields.data('source');
  const source =
    sourceData === undefined
      ? decoding.expected(fields.pathOf('source'), 'a Pinned')
      : pinnedOf(decoding, sourceData, fields.pathOf('source'));
  return name === undefined || version === undefined || source === undefined
    ? undefined
    : { name, version, source };
}

function lockedValue({ name, version, source }: Locked): WrittenValue {
  return {
    kind: 'struct',
    type: 'Locked',
    fields: [
      ['name', writtenString(name)],
      ['version', writtenString(version)],
      ['source', pinnedValue(source)],
    ],
  };
}

function pinnedOf(decoding: Decoding, data: ConstantData, path: DataPath): Pinned | undefined {
  const fields = decoding.fields(data, path, 'a Pinned');
  if (fields === undefined || data.kind !== 'variant') {
    return fields === undefined ? undefined : decoding.expected(path, 'a Pinned');
  }
  switch (data.name) {
    case 'Git': {
      const [url, ref] = ['url', 'ref'].map((name) => fields.string(name));
      const dir = checked(fields, 'dir', repositoryFolderOf, packageDiagnostics.invalidFolder);
      const commit = checked(fields, 'commit', fullCommitOf, packageDiagnostics.invalidCommit);
      const hash = checked(fields, 'hash', contentHashOf, packageDiagnostics.invalidHash);
      return url === undefined ||
        ref === undefined ||
        dir === undefined ||
        commit === undefined ||
        hash === undefined
        ? undefined
        : { kind: 'git', url, ref, dir, commit, hash };
    }
    case 'Path': {
      const dir = checked(fields, 'dir', localFolderOf, packageDiagnostics.invalidFolder);
      return dir === undefined ? undefined : { kind: 'path', dir };
    }
    default:
      return decoding.expected(path, 'a Pinned');
  }
}

function pinnedValue(pinned: Pinned): WrittenValue {
  const fields: readonly (readonly [string, string])[] =
    pinned.kind === 'git'
      ? [
          ['url', pinned.url],
          ['ref', pinned.ref],
          ['dir', pinned.dir],
          ['commit', pinned.commit],
          ['hash', pinned.hash],
        ]
      : [['dir', pinned.dir]];
  return {
    kind: 'variant',
    type: 'Pinned',
    name: pinned.kind === 'git' ? 'Git' : 'Path',
    fields: fields.map(([field, value]) => [field, writtenString(value)]),
  };
}

const sha256Hex = /^[0-9a-f]{64}$/u;

/** A pin's commit: a full commit name, so a pin never moves as a branch would. */
function fullCommitOf(text: string): string | undefined {
  return isFullCommit(text) ? text : undefined;
}

/** A pin's content hash, as `contentHash` writes one. */
function contentHashOf(text: string): string | undefined {
  return sha256Hex.test(text) ? text : undefined;
}
