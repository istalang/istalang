/**
 * A program's keys: what its run tables (run-tables.ts) don't say of what a snapshot persists by
 * number, and another build reads it by (legend.ts). A host's deploy alone reads them, so
 * a built module carries them only where its program makes instances, and no run holds them.
 *
 * - **Functions and dictionaries** by their keys' numbers, each with its ista instance's
 *   fingerprint, the names of what its closure carries and their types, and, for an entry several
 *   instances share with no dictionary, every other one's key and types.
 * - **Types** by their keys' numbers, each with what completes an older value of it: the function
 *   computing a row's defaults, and which variant is `none`.
 * - **Context constants** (§7.1), which a snapshot keeps by name, by their types, read off the code
 *   making them.
 * - **Names** are for a refusal to say what it means; nothing is found by one.
 */

import { z } from 'zod';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { defineFormat } from '../formats/format.ts';
import { variantIndex } from '../operands.ts';
import { functionId } from '../table-ids.ts';
import { dictionary } from '../tables/dictionaries.ts';
import { capturedTypes, codeFunction, type FunctionDefinition } from '../tables/functions.ts';
import type { Definition } from '../tables/index.ts';
import { fieldsEntry } from '../tables/instance-reference.ts';
import { type TypeDefinition, typeReference } from '../tables/types.ts';
import { integer } from '../values/on-disk.ts';

/** A key's number or a fingerprint, as JSON holds one: any integer, a bigint in memory. */
const keyNumber = integer;

export const programKeys = z.strictObject({
  functions: z.array(
    z.strictObject({
      key: keyNumber,
      name: z.string(),
      fingerprint: keyNumber.optional(),
      /** What a closure of it carries, in order; absent where it carries nothing. */
      captures: z.array(z.strictObject({ name: z.string(), type: typeReference })).optional(),
      sharing: codeFunction.shape.sharing,
    }),
  ),
  dictionaries: z.array(
    z.strictObject({
      key: keyNumber,
      function: functionId,
      fingerprint: keyNumber.optional(),
      captures: dictionary.shape.captures,
    }),
  ),
  types: z.array(
    z.strictObject({
      key: keyNumber,
      name: z.string(),
      /** Set on a union `none` is a member of, by which variant (§4.2): what a missing field holds. */
      none: variantIndex.optional(),
      /**
       * What computes each row's defaults (../tables/types.ts), a struct's one or its variants', in
       * order, null where nothing does; absent where nothing does any.
       */
      defaults: z.array(fieldsEntry.nullable()).optional(),
    }),
  ),
  contextConstants: z.array(z.strictObject({ name: z.string(), type: typeReference })),
});

export type ProgramKeys = z.output<typeof programKeys>;

/** The keys' format version, bumped with every change to their shape. */
const version = 2;

/** The keys' canonical text, which a program's identity covers. */
export const programKeysFormat = defineFormat('istalang-program-keys', version, programKeys);

/** The keys of `definition` (the banner). */
export function programKeysOf(definition: Definition): ProgramKeys {
  const { functions, functionKeys, types, typeKeys, dictionaries, dictionaryKeys } = definition;
  return {
    functions: functions.map((entry, at) => ({
      key: keyAt(functionKeys, at),
      name: entry.name,
      ...fingerprintOf(entry),
      ...capturesOf(entry),
      ...(entry.sharing === undefined ? {} : { sharing: entry.sharing }),
    })),
    dictionaries: dictionaries.map((each, at) => ({
      key: keyAt(dictionaryKeys, at),
      function: each.function,
      ...(each.fingerprint === undefined ? {} : { fingerprint: each.fingerprint }),
      ...(each.captures === undefined ? {} : { captures: each.captures }),
    })),
    types: types.map((entry, at) => ({
      key: keyAt(typeKeys, at),
      name: entry.name,
      ...(entry.kind === 'enum' && entry.none !== undefined ? { none: entry.none } : {}),
      ...defaultsOf(entry),
    })),
    contextConstants: contextConstantsOf(functions),
  };
}

function keyAt(keys: readonly bigint[], at: number): bigint {
  return keys[at] ?? unreachable(`Nothing is keyed ${String(at)}.`);
}

function fingerprintOf(entry: FunctionDefinition): { readonly fingerprint?: bigint } {
  return entry.kind === 'code' && entry.fingerprint !== undefined
    ? { fingerprint: entry.fingerprint }
    : {};
}

function defaultsOf(entry: TypeDefinition): Pick<ProgramKeys['types'][number], 'defaults'> {
  const rows = entry.kind === 'enum' ? entry.variants : [entry];
  const defaults = rows.map((row) => ('defaults' in row ? (row.defaults ?? null) : null));
  return defaults.every((each) => each === null) ? {} : { defaults };
}

function capturesOf(entry: FunctionDefinition): Pick<ProgramKeys['functions'][number], 'captures'> {
  if (entry.kind !== 'code' || entry.captures.length === 0) {
    return {};
  }
  const types = capturedTypes(entry);
  return {
    captures: entry.captures.map((name, at) => ({
      name,
      type: types[at] ?? unreachable('A capture has a register.'),
    })),
  };
}

/** Each context constant the program's code makes, by name, with its type. */
function contextConstantsOf(
  functions: readonly FunctionDefinition[],
): ProgramKeys['contextConstants'] {
  const constants = new Map(
    functions.flatMap((entry) =>
      entry.kind === 'code'
        ? entry.instructions.flatMap((each) =>
            each.kind === 'contextConstant'
              ? [
                  [
                    each.name,
                    entry.registers[each.dst]?.type ?? unreachable('A constant has a register.'),
                  ] as const,
                ]
              : [],
          )
        : [],
    ),
  );
  return [...constants].map(([name, type]) => ({ name, type }));
}
