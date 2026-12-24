/**
 * A package's manifest values (proposal 18, `/std/package` `Package`): read from the `const package`
 * data with every check its types can't state (a semver version, a Git name, a toolchain range, a
 * program's name and entry, a link key's form), and written back (`manifestText`), side by side so
 * the manifest's schema has one TypeScript home. Each problem names the path of the part that is
 * wrong, for the check to place at the code that wrote it (../manifest-check.ts). Names, versions
 * and keys are built through their own constructors (../../manifest.ts,
 * ../../../foundation/language/names/package-paths.ts), so a decoded value holds only canonical
 * forms; a field at its default is left out when written.
 */

import { satisfies, validRange } from 'semver';
import {
  importPathOf,
  modulePlaceOf,
  spelledImportPath,
} from '../../../foundation/language/names/import-paths.ts';
import type { LinkKey } from '../../../foundation/language/names/package-paths.ts';
import { packageRoot } from '../../../foundation/language/names/path-segments.ts';
import type { ConstantData, DataPath } from '../../../foundation/language/values/constant-data.ts';
import {
  isProgramName,
  type Manifest,
  type PackageProgram,
  packageNameOf,
  type Source,
  versionOf,
} from '../../manifest.ts';
import { checked, type Decoded, Decoding, type Fields } from '../data-decoding.ts';
import { packageDiagnostics } from '../diagnostics.ts';
import { schemaModuleText, type WrittenValue, writtenString } from '../schema-text.ts';
import { linkKeyAt, sourceOf, sourceValue } from './source.ts';

/** The constant a manifest exports. */
export const manifestConstant = 'package';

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

/** The formatted source of the manifest stating `manifest`, its fields at their defaults left out. */
export function manifestText(manifest: Manifest): string {
  const optional = (name: string, value: WrittenValue | undefined) =>
    value === undefined ? [] : [[name, value] as const];
  const strings = (values: readonly string[]): WrittenValue | undefined =>
    values.length === 0 ? undefined : { kind: 'list', items: values.map(writtenString) };
  const map = <Value>(
    entries: ReadonlyMap<string, Value>,
    written: (value: Value) => WrittenValue,
  ): WrittenValue | undefined =>
    entries.size === 0
      ? undefined
      : {
          kind: 'map',
          entries: [...entries].map(([key, value]) => [key, written(value)] as const),
        };
  return schemaModuleText(manifestConstant, {
    kind: 'struct',
    type: 'Package',
    fields: [
      ['name', writtenString(manifest.name)],
      ['version', writtenString(manifest.version)],
      ['ista', writtenString(manifest.ista)],
      ['license', writtenString(manifest.license)],
      ...optional(
        'description',
        manifest.description === '' ? undefined : writtenString(manifest.description),
      ),
      ...optional('authors', strings(manifest.authors)),
      ...optional('keywords', strings(manifest.keywords)),
      ...optional(
        'homepage',
        manifest.homepage === undefined ? undefined : writtenString(manifest.homepage),
      ),
      ...optional('programs', map(manifest.programs, programValue)),
      ...optional('links', map(manifest.links, sourceValue)),
    ],
  });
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

/** `program` as the schema writes it: a `Program`, its hosts left out where it has none. */
function programValue({ main, hosts }: PackageProgram): WrittenValue {
  return {
    kind: 'struct',
    type: 'Program',
    fields: [
      ['main', writtenString(main)],
      ...(hosts.length === 0
        ? []
        : [['hosts', { kind: 'list', items: hosts.map(writtenString) }] as const]),
    ],
  };
}

/** The path to the program `name` in a manifest's data. */
function programPath(name: string): DataPath {
  return [
    { kind: 'field', name: 'programs' },
    { kind: 'entry', key: name },
  ];
}

/** The path to the entry module of the program `name` in a manifest's data. */
export function programEntryPath(name: string): DataPath {
  return [...programPath(name), { kind: 'field', name: 'main' }];
}

/** The path to the host of the program `name` at `index` in a manifest's data. */
export function programHostPath(name: string, index: number): DataPath {
  return [...programPath(name), { kind: 'field', name: 'hosts' }, { kind: 'item', index }];
}

function programs(fields: Fields): ReadonlyMap<string, PackageProgram> {
  const { decoding } = fields;
  return new Map(
    decoding
      .entries(fields.data('programs'), fields.pathOf('programs'))
      .flatMap(({ key, value, path, keyPath }) => {
        if (!isProgramName(key)) {
          decoding.report(keyPath, (span) => packageDiagnostics.invalidProgramName(span, key));
          return [];
        }
        const program = decoding.fields(value, path, 'a Program');
        if (program === undefined) {
          return [];
        }
        const main = checked(
          program,
          'main',
          programModuleOf,
          packageDiagnostics.invalidProgramEntry,
        );
        const hosts = decoding.strings(program.data('hosts'), program.pathOf('hosts'));
        return main === undefined ? [] : [[key, { main, hosts }] as const];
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
