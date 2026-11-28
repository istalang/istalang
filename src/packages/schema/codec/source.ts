/**
 * A `Source`, where a manifest's link comes from (proposal 18, `/std/package`): read from a
 * manifest's data (`sourceOf`) and written back as a variant (`sourceValue`), side by side so a new
 * field or variant changes one place. A Git `dir` is a folder inside its repository and a `Path`'s
 * is relative to the manifest, each in its normal form (../../folders.ts); a symlink's target is a
 * link key (`linkKeyAt`). An optional field at its default is left out when written.
 */

import { type LinkKey, linkKeyOf } from '../../../foundation/language/names/package-paths.ts';
import type { ConstantData, DataPath } from '../../../foundation/language/values/constant-data.ts';
import { joinedFolder, repositoryFolderOf } from '../../folders.ts';
import type { Source } from '../../manifest.ts';
import { checked, type Decoding } from '../data-decoding.ts';
import { packageDiagnostics } from '../diagnostics.ts';
import { type WrittenVariant, writtenString } from '../schema-text.ts';

export function sourceOf(
  decoding: Decoding,
  data: ConstantData,
  path: DataPath,
): Source | undefined {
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

/** `source` as the schema writes it: a `Source` variant, `dir` left out at its default. */
export function sourceValue(source: Source): WrittenVariant {
  const variant = (
    name: string,
    fields: readonly (readonly [string, string])[],
  ): WrittenVariant => ({
    kind: 'variant',
    type: 'Source',
    name,
    fields: fields.map(([field, value]) => [field, writtenString(value)]),
  });
  switch (source.kind) {
    case 'git':
      return variant('Git', [
        ['url', source.url],
        ['ref', source.ref],
        ...(source.dir === '' ? [] : ([['dir', source.dir]] as const)),
      ]);
    case 'path':
      return variant('Path', [['dir', source.dir]]);
    case 'symlink':
      return variant('Symlink', [['path', source.path]]);
    default: {
      const unhandled: never = source;
      return unhandled;
    }
  }
}

/** `text` as a link key, reported at `path` when it is none. */
export function linkKeyAt(decoding: Decoding, text: string, path: DataPath): LinkKey | undefined {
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

/** A `Path` source's folder: relative to the manifest's own folder, in its normal form. */
export function localFolderOf(dir: string): string | undefined {
  return joinedFolder('', dir);
}
