/**
 * The manifest's and lockfile's values as the toolchain reads and writes them (proposal 18): the
 * one TypeScript home of the `/std/package` schema. A reading arrives as plain data
 * (foundation/language/values/constant-data.ts), already typed by the compiler, so decoding checks
 * only what the types can't state: a semver version, a Git name, a link key's form, a program's
 * name and entry. Each problem names the path of the part that is wrong, for the check to place at
 * the code that wrote it (manifest-check.ts). Names, versions and keys are built through their own
 * constructors (../manifest.ts, ../../foundation/language/names/package-paths.ts), so a decoded
 * value holds only canonical forms.
 */

import { satisfies, validRange } from 'semver';
import type { Diagnostic } from '../../foundation/diagnostics/diagnostic.ts';
import {
  importPathOf,
  modulePlaceOf,
  spelledImportPath,
} from '../../foundation/language/names/import-paths.ts';
import {
  type CopyPath,
  copyAt,
  type LinkKey,
  linkKeyOf,
} from '../../foundation/language/names/package-paths.ts';
import { packageRoot } from '../../foundation/language/names/path-segments.ts';
import type { ConstantData, DataPath } from '../../foundation/language/values/constant-data.ts';
import type { Span } from '../../foundation/text/span.ts';
import { joinedFolder, repositoryFolderOf } from '../folders.ts';
import { isFullCommit, type Lock, type Locked, type Pinned } from '../lock.ts';
import {
  isProgramName,
  type Manifest,
  type PackageName,
  packageNameOf,
  type Source,
  type Version,
  versionOf,
} from '../manifest.ts';
import { type Decoded, Decoding, type Fields } from './data-decoding.ts';
import { packageDiagnostics } from './diagnostics.ts';

/** The manifest the `const package` data states, built with `toolchain`, the running version. */
export function decodeManifest(data: ConstantData, toolchain: string): Decoded<Manifest> {
  const decoding = new Decoding();
  const fields = decoding.fields(data, [], 'a Package');
  if (fields === undefined) {
    return decoding.decoded<Manifest>(undefined);
  }
  const name = checked(fields, 'name', packageNameOf, packageDiagnostics.invalidName);
  const version = checked(fields, 'version', versionOf, packageDiagnostics.invalidVersion);
  const ista = toolchainRange(fields, toolchain);
  const license = fields.string('license');
  const description = fields.string('description');
  const homepage = fields.data('homepage');
  const manifest = {
    name,
    version,
    ista,
    license,
    description,
    authors: decoding.strings(fields.data('authors'), fields.pathOf('authors')),
    keywords: decoding.strings(fields.data('keywords'), fields.pathOf('keywords')),
    homepage:
      homepage?.kind === 'primitive' && homepage.value === null
        ? undefined
        : fields.string('homepage'),
    programs: programs(fields),
    links: links(fields),
  };
  return decoding.decoded(
    name === undefined ||
      version === undefined ||
      ista === undefined ||
      license === undefined ||
      description === undefined
      ? undefined
      : { ...manifest, name, version, ista, license, description },
  );
}

/** The field `name` built by `build`, or reported by `invalid` where it builds none. */
function checked<Value>(
  fields: Fields,
  name: string,
  build: (text: string) => Value | undefined,
  invalid: (span: Span, text: string) => Diagnostic,
): Value | undefined {
  const text = fields.string(name);
  const value = text === undefined ? undefined : build(text);
  return value === undefined && text !== undefined
    ? fields.decoding.report(fields.pathOf(name), (span) => invalid(span, text))
    : value;
}

/** A `Path` source's folder: relative to the manifest's own folder, in its normal form. */
function localFolderOf(dir: string): string | undefined {
  return joinedFolder('', dir);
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

function toolchainRange(fields: Fields, toolchain: string): string | undefined {
  const range = fields.string('ista');
  if (range === undefined) {
    return undefined;
  }
  const path = fields.pathOf('ista');
  if (validRange(range) === null) {
    return fields.decoding.report(path, (span) =>
      packageDiagnostics.invalidToolchainRange(span, range),
    );
  }
  return satisfies(toolchain, range, { includePrerelease: true })
    ? range
    : fields.decoding.report(path, (span) =>
        packageDiagnostics.unsupportedToolchain(span, range, toolchain),
      );
}

/** The path to the entry of the program `name` in a manifest's data. */
export function programEntryPath(name: string): DataPath {
  return [
    { kind: 'field', name: 'programs' },
    { kind: 'entry', key: name },
  ];
}

function programs(fields: Fields): ReadonlyMap<string, string> {
  const { decoding } = fields;
  return new Map(
    decoding
      .entries(fields.data('programs'), fields.pathOf('programs'))
      .flatMap(({ key, value, keyPath }) => {
        const path = programEntryPath(key);
        if (!isProgramName(key)) {
          decoding.report(keyPath, (span) => packageDiagnostics.invalidProgramName(span, key));
          return [];
        }
        const entry = decoding.string(value, path);
        const module = entry === undefined ? undefined : programModuleOf(entry);
        if (entry !== undefined && module === undefined) {
          decoding.report(path, (span) => packageDiagnostics.invalidProgramEntry(span, entry));
        }
        return module === undefined ? [] : [[key, module] as const];
      }),
  );
}

/** `text` as a program's entry, a module of the package in its normal form; undefined for none. */
function programModuleOf(text: string): string | undefined {
  const path = importPathOf(text);
  const normal = path?.kind === 'absolute' ? spelledImportPath(path) : undefined;
  const place = normal === undefined ? undefined : modulePlaceOf(normal);
  return place?.copy === packageRoot && place.path.length > 0 ? normal : undefined;
}

/** The links, by key; two keys alike once normalized (`/lib/a`, `/lib/a/`) are one link written twice. */
function links(fields: Fields): ReadonlyMap<LinkKey, Source> {
  const { decoding } = fields;
  const read = new Map<LinkKey, Source>();
  for (const { key, value, path, keyPath } of decoding.entries(
    fields.data('links'),
    fields.pathOf('links'),
  )) {
    const linkKey = linkKeyAt(decoding, key, keyPath);
    const source = sourceOf(decoding, value, path);
    if (linkKey !== undefined && read.has(linkKey)) {
      decoding.report(keyPath, (span) => packageDiagnostics.duplicateLinkKey(span, linkKey));
    } else if (linkKey !== undefined && source !== undefined) {
      read.set(linkKey, source);
    }
  }
  return read;
}

/** `text` as a link key, reported at `path` when it is none. */
function linkKeyAt(decoding: Decoding, text: string, path: DataPath): LinkKey | undefined {
  const reading = linkKeyOf(text);
  switch (reading.kind) {
    case 'key':
      return reading.key;
    case 'malformed':
      return decoding.report(path, (span) => packageDiagnostics.malformedLinkKey(span, text));
    case 'reservedRoot':
      return decoding.report(path, (span) => packageDiagnostics.reservedLinkKey(span, text));
    default: {
      const unhandled: never = reading;
      return unhandled;
    }
  }
}

function sourceOf(decoding: Decoding, data: ConstantData, path: DataPath): Source | undefined {
  const fields = decoding.fields(data, path, 'a Source');
  if (fields === undefined || data.kind !== 'variant') {
    return fields === undefined ? undefined : decoding.expected(path, 'a Source');
  }
  switch (data.name) {
    case 'Git': {
      const url = fields.string('url');
      const ref = fields.string('ref');
      const dir = checked(fields, 'dir', repositoryFolderOf, packageDiagnostics.invalidFolder);
      return url === undefined || ref === undefined || dir === undefined
        ? undefined
        : { kind: 'git', url, ref, dir };
    }
    case 'Path': {
      const dir = checked(fields, 'dir', localFolderOf, packageDiagnostics.invalidFolder);
      return dir === undefined ? undefined : { kind: 'path', dir };
    }
    case 'Symlink': {
      const target = fields.string('path');
      const key =
        target === undefined ? undefined : linkKeyAt(decoding, target, fields.pathOf('path'));
      return key === undefined ? undefined : { kind: 'symlink', path: key };
    }
    default:
      return decoding.expected(path, 'a Source');
  }
}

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
