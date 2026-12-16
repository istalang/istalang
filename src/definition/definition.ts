/**
 * A Definition: the whole compiled program, the contract between lowering and every backend
 * (docs/arch/definition.md), and the one home of its persisted form.
 *
 * It is a flat set of tables (modules, types, functions, constants) that refer to each other by
 * index. A deploy writes it once; the store keys its bytes by the program's identity, the hash of
 * the tables its run reads (tables/run-tables.ts `keyedTablesOf`), which a built module of it has
 * too, and every instance refers to that identity for its whole life.
 *
 * - Its bytes are avsc's (formats/binary-format.ts), derived from its zod schema, which never runs
 *   on one. Whatever carries a Definition carries an `EncodedDefinition`; nothing outside this
 *   module knows how it is encoded. A built module embeds the tables its run reads instead
 *   (tables/run-tables.ts).
 * - Validation covers more than shapes (./validation/): every index lands in its table, no
 *   constant holds a handle, and every owned register is let go of exactly once on every path (the
 *   ownership verifier). It runs where bytes come from outside the toolchain (a store, a file), so a
 *   hand-edited or corrupted Definition is refused at load, never midway through an instance; the
 *   toolchain's own output is trusted, encoded once and not read back.
 */

import { defineBinaryFormat } from './formats/binary-format.ts';
import { FormatError } from './formats/format.ts';
import { type Definition, tables } from './tables/index.ts';
import { keyedTablesOf } from './tables/run-tables.ts';
import { validationIssues } from './validation/index.ts';

const name = 'istalang-definition';

const version = 24;

const definitionFormat = defineBinaryFormat(name, version, tables);

/** Checks the ABI of an already encoded Definition while keeping its trusted in-memory body. */
export const requireDefinitionEnvelope = definitionFormat.requireHeader;

/** A Definition and the program's identity, which its bytes are keyed by. */
export interface KeyedDefinition {
  readonly definition: Definition;
  readonly hash: string;
}

/** A Definition with its persisted bytes and the program's identity. */
export interface EncodedDefinition extends KeyedDefinition {
  readonly bytes: Uint8Array;
}

/** The toolchain's own Definition, encoded once; throws FormatError where it doesn't fit. */
export function encodeDefinition(definition: Definition): EncodedDefinition {
  return {
    definition,
    bytes: definitionBytes(definition),
    hash: keyedTablesOf({ definition }).hash,
  };
}

/** `definition`'s persisted bytes, unvalidated; throws FormatError where it doesn't fit. */
export function definitionBytes(definition: Definition): Uint8Array {
  return definitionFormat.write(definition);
}

/** Bytes from outside the toolchain (a store, a file), decoded and validated; throws FormatError. */
export function readDefinition(bytes: Uint8Array): EncodedDefinition {
  const definition = definitionFormat.read(bytes);
  requireValid(definition);
  return { definition, bytes, hash: keyedTablesOf({ definition }).hash };
}

/** Throws FormatError naming every way `definition` breaks what validation checks. */
export function requireValid(definition: Definition): void {
  const issues = validationIssues(definition);
  if (issues.length > 0) {
    throw new FormatError(
      `Invalid ${name} body:\n${issues.map((issue) => `✖ ${issue}`).join('\n')}`,
    );
  }
}
