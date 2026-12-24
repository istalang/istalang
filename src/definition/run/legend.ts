/**
 * A program's legend (docs/arch/definition.md, "Legend"): what each number a snapshot of its
 * instances holds means, by key, name and position in source, so a run of any other build can read
 * the snapshot (runtime/host/programs/translation/). A store keeps one per program identity.
 *
 * - **Derived, never written by hand:** from the program's run tables and keys
 *   (program-keys.ts), which its identity covers, so one identity has one legend.
 * - **References are its own:** a type is an index into its own type table, whose entries say their
 *   keys, so another legend's reads them by key.
 * - **What isn't there can't be read:** a live entry's `park`s, registers and code, which no
 *   snapshot names.
 * - Rejected: proposal 26's interface format (../formats/interface.ts), which describes JSON
 *   crossing to a host, is written only on demand, and holds no positions.
 */

import { z } from 'zod';
import { memo } from '../../foundation/structures/memo/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { defineFormat } from '../formats/format.ts';
import { typeId } from '../table-ids.ts';
import { type FieldsEntry, fieldsEntry } from '../tables/instance-reference.ts';
import { type RunType, typeReference } from '../tables/types.ts';
import { type ProgramKeys, programKeys } from './program-keys.ts';
import { runPark } from './run-frames.ts';
import { frameOf, type RunTables } from './run-tables.ts';

const { functions, dictionaries, types, contextConstants } = programKeys.shape;

/** A struct's fields, or a variant's: each named, in the order a value holds them. */
const row = z.strictObject({
  /** A variant's name; empty for a struct's one row. */
  name: z.string(),
  fields: z.array(z.strictObject({ name: z.string(), type: typeReference })),
  defaults: fieldsEntry.optional(),
});

export type LegendRow = z.output<typeof row>;

const legend = z.strictObject({
  functions: z.array(
    functions.element.extend({
      /** An ista entry's `park`s: their labels, sites and what each keeps, by key, in order. */
      parks: z
        .array(runPark.pick({ at: true, site: true }).extend({ keeps: z.array(z.string()) }))
        .optional(),
    }),
  ),
  dictionaries,
  types: z.array(
    types.element.omit({ defaults: true }).extend({
      kind: z.enum(['struct', 'enum', 'shared', 'extern', 'alias']),
      /** Whether a value of it may reach a disposable, which dropping it must dispose. */
      disposable: z.boolean(),
      rows: z.array(row),
      /** A shared struct's value: the struct its cell holds, whose one row is its own. */
      value: typeId.optional(),
    }),
  ),
  contextConstants,
});

export type Legend = z.output<typeof legend>;

/** The format's version, bumped with every change to its shape (../formats/format.ts). */
const version = 1;

export const legendFormat = defineFormat('istalang-legend', version, legend);

const legends = new WeakMap<ProgramKeys, Legend>();
const legendTexts = new WeakMap<Legend, string>();

/** The text a store keeps of a program's legend, written once however many runtimes deploy it. */
export function legendTextOf(tables: RunTables, keys: ProgramKeys): string {
  const its = legendOf(tables, keys);
  return memo(legendTexts, its, () => legendFormat.write(its));
}

/** The legend of the program of `tables` and `keys`. */
export function legendOf(tables: RunTables, keys: ProgramKeys): Legend {
  return memo(legends, keys, () => ({
    functions: keys.functions.map((each, index) => {
      const frame = frameOf(tables, index);
      return frame?.mode === 'ista'
        ? {
            ...each,
            parks: frame.parks.map(({ at, site, keeps }) => ({
              at,
              site,
              keeps: keeps.map(({ key }) => key),
            })),
          }
        : each;
    }),
    dictionaries: keys.dictionaries,
    types: keys.types.map(({ defaults = [], ...each }, index) => {
      const entry = tables.types[index] ?? unreachable(`No type ${String(index)}.`);
      return {
        ...each,
        kind: entry.kind,
        disposable: entry.disposable,
        ...laidOut(entry, tables.types, defaults),
      };
    }),
    contextConstants: keys.contextConstants,
  }));
}

/** The rows of `entry`, each with what computes its `defaults`, and what a shared struct's cell holds. */
function laidOut(
  entry: RunType,
  among: readonly RunType[],
  defaults: readonly (FieldsEntry | null)[],
): Pick<Legend['types'][number], 'rows' | 'value'> {
  const rowOf = (name: string, fields: LegendRow['fields'], position = 0): LegendRow => {
    const computed = defaults[position] ?? null;
    return {
      name,
      fields: fields.map((field) => ({ name: field.name, type: field.type })),
      ...(computed === null ? {} : { defaults: computed }),
    };
  };
  switch (entry.kind) {
    case 'struct':
      return { rows: [rowOf('', entry.fields)] };
    case 'enum':
      return { rows: entry.variants.map(({ name, fields }, at) => rowOf(name, fields, at)) };
    case 'shared': {
      const value = among[entry.value];
      return value?.kind === 'struct'
        ? { rows: [rowOf('', value.fields)], value: entry.value }
        : unreachable("A shared struct's cell holds a struct.");
    }
    default:
      return { rows: [] };
  }
}
