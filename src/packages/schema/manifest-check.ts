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
import { decodeLock, lockConstant } from './codec/lock.ts';
import {
  decodeManifest,
  manifestConstant,
  programEntryPath,
  programHostPath,
} from './codec/manifest.ts';
import type { Decoded, Problem } from './data-decoding.ts';
import { packageDiagnostics } from './diagnostics.ts';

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

/** Why a program's host names no file to load. */
export type NoHost = 'missingHost' | 'nestedHost' | 'unlinkedHost' | 'gitHost';

/** What a manifest is checked against beyond its own values. */
interface ManifestSurroundings {
  /** Whether the package's loader finds a module at a path, as each program's entry needs. */
  readonly isModule: (path: string) => boolean;
  /**
   * Why a program's host at a path can't be loaded, if so. Left out where the packages it may lie in
   * aren't known yet, as while they are being fetched.
   */
  readonly noHostAt?: ((path: string) => NoHost | undefined) | undefined;
  /** What resolving its links over the lock and `vendor/` found wrong, as problems of it. */
  readonly links?: readonly Problem[];
}

/**
 * The check of the manifest `module`, for a toolchain at `toolchain`, its running version: its
 * values, and beyond them what no data alone can say (`ManifestSurroundings`).
 */
export function manifestCheck(
  module: ModuleId,
  toolchain: string,
  { isModule, noHostAt = () => undefined, links = [] }: ManifestSurroundings,
): ConstantCheck {
  return schemaCheck(module, manifestModule(toolchain), ({ programs }, spanOf) => [
    ...[...programs].flatMap(([name, { main, hosts }]) => [
      ...(isModule(main)
        ? []
        : [packageDiagnostics.missingProgramEntry(spanOf(programEntryPath(name)), main)]),
      ...hosts.flatMap((host, index) => {
        const why = noHostAt(host);
        return why === undefined
          ? []
          : [packageDiagnostics[why](spanOf(programHostPath(name, index)), host)];
      }),
    ]),
    ...links.map(({ path, diagnostic }) => diagnostic(spanOf(path))),
  ]);
}

/**
 * A schema constant as read: its value, or why it has none: what its check reports (none where
 * checking computed no value, which the checker's own diagnostics say).
 */
export type SchemaValue<Value> =
  | { readonly kind: 'decoded'; readonly value: Value }
  | { readonly kind: 'undecoded'; readonly diagnostics: readonly Diagnostic[] };

/** The manifest a reading of `const package` states, or why it states none. */
export function manifestOfReading(
  reading: ConstantReading,
  toolchain: string,
): SchemaValue<Manifest> {
  return schemaValueOf(reading, manifestModule(toolchain));
}

/** The check of the lockfile, read as the module `module`. */
export function lockCheck(module: ModuleId): ConstantCheck {
  return schemaCheck(module, lockModule, () => []);
}

/** The lock a reading of `const lock` states, or why it states none. */
export function lockOfReading(reading: ConstantReading): SchemaValue<Lock> {
  return schemaValueOf(reading, lockModule);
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

function schemaValueOf<Value>(
  reading: ConstantReading,
  schema: SchemaModule<Value>,
): SchemaValue<Value> {
  const { value } = reading;
  const decoded = value.kind === 'computed' ? schema.decode(value.data) : undefined;
  return decoded?.kind === 'decoded'
    ? { kind: 'decoded', value: decoded.value }
    : { kind: 'undecoded', diagnostics: valueDiagnostics(reading, schema, () => []) };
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
