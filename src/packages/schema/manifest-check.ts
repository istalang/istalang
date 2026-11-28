/**
 * A package's manifest and the root's lockfile as modules (proposal 18): each exports one constant
 * (`const package`, `const lock`), imports only from `/std`, and states values its types can't
 * check alone (schema/codec.ts). This is the one home of that validation: a constant check
 * (compiler/program/constant-checks.ts) for each, so every app that diagnoses the module reports
 * it at the code that wrote each wrong part, and the readers apps take the values with
 * (`manifestOfReading`, `lockOfReading`) decode them by the same rules.
 */

import type { ConstantCheck, ConstantReading } from '../../compiler/program/constant-checks.ts';
import { isStdModuleId, type ModuleId } from '../../compiler/program/module-ids.ts';
import type { Diagnostic } from '../../foundation/diagnostics/diagnostic.ts';
import type { ConstantData, DataPath } from '../../foundation/language/values/constant-data.ts';
import type { Span } from '../../foundation/text/span.ts';
import type { Lock } from '../lock.ts';
import type { Manifest } from '../manifest.ts';
import { decodeLock, decodeManifest, programEntryPath } from './codec.ts';
import type { Decoded, Problem } from './data-decoding.ts';
import { packageDiagnostics } from './diagnostics.ts';

/** The constant a manifest exports. */
export const manifestConstant = 'package';

/** The constant a lockfile exports. */
export const lockConstant = 'lock';

type Decode<Value> = (data: ConstantData) => Decoded<Value>;

/** A module exporting one constant of the `/std/package` schema: its name and how it decodes. */
interface SchemaModule<Value> {
  readonly constant: string;
  readonly decode: Decode<Value>;
  /** What is reported when the module declares no such constant. */
  readonly undeclared: (span: Span) => Diagnostic;
}

function manifestModule(toolchain: string): SchemaModule<Manifest> {
  return {
    constant: manifestConstant,
    decode: (data) => decodeManifest(data, toolchain),
    undeclared: packageDiagnostics.noManifest,
  };
}

const lockModule: SchemaModule<Lock> = {
  constant: lockConstant,
  decode: decodeLock,
  undeclared: packageDiagnostics.noLock,
};

/**
 * The check of the manifest `module`, for a toolchain at `toolchain`, its running version: its
 * values, and beyond them what no data alone can say: each program's entry against the package's
 * modules (`isModule`, whether the package's loader finds a module at a path), and what resolving
 * its links over the lock and `vendor/` found wrong (`links`, problems of this manifest).
 */
export function manifestCheck(
  module: ModuleId,
  toolchain: string,
  isModule: (path: string) => boolean,
  links: readonly Problem[] = [],
): ConstantCheck {
  return schemaCheck(module, manifestModule(toolchain), (manifest, spanOf) => [
    ...[...manifest.programs].flatMap(([name, entry]) =>
      isModule(entry)
        ? []
        : [packageDiagnostics.missingProgramEntry(spanOf(programEntryPath(name)), entry)],
    ),
    ...links.map(({ path, diagnostic }) => diagnostic(spanOf(path))),
  ]);
}

/** The manifest a reading of `const package` states; undefined when its diagnostics say why not. */
export function manifestOfReading(
  reading: ConstantReading,
  toolchain: string,
): Manifest | undefined {
  return decodedValueOf(reading, manifestModule(toolchain));
}

/** The check of the lockfile, read as the module `module`. */
export function lockCheck(module: ModuleId): ConstantCheck {
  return schemaCheck(module, lockModule, () => []);
}

/** The lock a reading of `const lock` states; undefined when its diagnostics say why not. */
export function lockOfReading(reading: ConstantReading): Lock | undefined {
  return decodedValueOf(reading, lockModule);
}

/** What is wrong with a decoded value beyond its data, its parts placed by `spanOf`. */
type Beyond<Value> = (value: Value, spanOf: (path: DataPath) => Span) => readonly Diagnostic[];

function schemaCheck<Value>(
  module: ModuleId,
  schema: SchemaModule<Value>,
  beyond: Beyond<Value>,
): ConstantCheck {
  return {
    module,
    constant: schema.constant,
    check: (reading) => [
      ...reading.imports.flatMap(({ target, span }) =>
        isStdModuleId(target) ? [] : [packageDiagnostics.nonStdImport(span, target)],
      ),
      ...valueDiagnostics(reading, schema, beyond),
    ],
  };
}

function decodedValueOf<Value>(
  { value }: ConstantReading,
  { decode }: SchemaModule<Value>,
): Value | undefined {
  if (value.kind !== 'computed') {
    return undefined;
  }
  const decoded = decode(value.data);
  return decoded.kind === 'decoded' ? decoded.value : undefined;
}

function valueDiagnostics<Value>(
  { value, start }: ConstantReading,
  { decode, undeclared }: SchemaModule<Value>,
  beyond: Beyond<Value>,
): readonly Diagnostic[] {
  switch (value.kind) {
    case 'undeclared':
      return [undeclared(start)];
    case 'uncomputed':
      return [];
    case 'computed': {
      const decoded = decode(value.data);
      return decoded.kind === 'decoded'
        ? beyond(decoded.value, value.spanOf)
        : decoded.problems.map(({ path, diagnostic }) => diagnostic(value.spanOf(path)));
    }
    default: {
      const unhandled: never = value;
      return unhandled;
    }
  }
}
