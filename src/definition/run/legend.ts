/**
 * A program's legend (docs/arch/definition.md, "Legend"): what each number a snapshot of its
 * instances holds means, by key, name and position in source, so a run of any other build can read
 * the snapshot (runtime/host/programs/translation/). A store keeps one per program identity.
 *
 * - **Derived, never written by hand:** from the program's run tables and keys
 *   (program-keys.ts), which its identity covers, so one identity has one legend.
 * - **References are its own:** a type is an index into its own type table, whose entries say their
 *   keys, so two legends' types are compared by key (`sameType`).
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
import { fieldsEntry } from '../tables/instance-reference.ts';
import { type RunType, type TypeReference, typeReference } from '../tables/types.ts';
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
    types.element.extend({
      kind: z.enum(['struct', 'enum', 'shared', 'extern', 'alias']),
      /** Whether a value of it may reach a disposable, which a cell of it counts its holders for. */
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
    types: keys.types.map((each, index) => {
      const entry = tables.types[index] ?? unreachable(`No type ${String(index)}.`);
      return {
        ...each,
        kind: entry.kind,
        disposable: entry.disposable,
        ...laidOut(entry, tables.types),
      };
    }),
    contextConstants: keys.contextConstants,
  }));
}

/** The rows of `entry`, and what a shared struct's cell holds. */
function laidOut(
  entry: RunType,
  among: readonly RunType[],
): Pick<Legend['types'][number], 'rows' | 'value'> {
  switch (entry.kind) {
    case 'struct':
      return { rows: [{ name: '', ...rowOf(entry) }] };
    case 'enum':
      return { rows: entry.variants.map((each) => ({ name: each.name, ...rowOf(each) })) };
    case 'shared': {
      const value = among[entry.value];
      return value?.kind === 'struct'
        ? { rows: [{ name: '', ...rowOf({ ...entry, fields: value.fields }) }], value: entry.value }
        : unreachable("A shared struct's cell holds a struct.");
    }
    default:
      return { rows: [] };
  }
}

function rowOf({
  fields,
  defaults,
}: Pick<LegendRow, 'fields' | 'defaults'>): Omit<LegendRow, 'name'> {
  return {
    fields: fields.map(({ name, type }) => ({ name, type })),
    ...(defaults === undefined ? {} : { defaults }),
  };
}

/** Whether `first` and `second`, of two legends, are one type, as `sameEntry` says of entries. */
export function sameType(
  first: TypeReference,
  second: TypeReference,
  sameEntry: (first: number, second: number) => boolean,
): boolean {
  const alike = (some: TypeReference, other: TypeReference) => sameType(some, other, sameEntry);
  const each = (some: readonly TypeReference[], other: readonly TypeReference[]) =>
    some.length === other.length &&
    some.every((part, at) => {
      const beside = other[at];
      return beside !== undefined && alike(part, beside);
    });
  switch (first.kind) {
    case 'primitive':
      return second.kind === 'primitive' && first.name === second.name;
    case 'named':
      return second.kind === 'named' && sameEntry(first.type, second.type);
    case 'tuple':
      return second.kind === 'tuple' && each(first.elements, second.elements);
    case 'function':
      return (
        second.kind === 'function' &&
        first.reachesDisposable === second.reachesDisposable &&
        each([...first.parameters, first.result], [...second.parameters, second.result])
      );
    case 'reference':
      return second.kind === 'reference' && alike(first.to, second.to);
    default: {
      const unhandled: never = first;
      return unhandled;
    }
  }
}
