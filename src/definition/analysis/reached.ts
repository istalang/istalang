/**
 * What a Definition's starts reach: every function, type, constant and dictionary a path of
 * references leads to: what a program narrowed to those starts would ship. A function only named
 * as a value ships, as one called does; what a start may call is ./calls.ts's.
 *
 * References are found by walking each table's schema (../references.ts), so a reference a new
 * instruction or table field makes is followed as it is declared. An entry's `body` is not: it only
 * names its family's entry of least key, whose closures `==` reads alike (§6.4), and which entry
 * that is follows the names of its instances' types. Followed, it counts an instance no start runs,
 * and renaming a type changes the count; a program built for the starts alone names one of its own.
 */

import { nodesReachedFrom } from '../../foundation/structures/graphs/reachable.ts';
import { type ReferenceKind, referencesIn } from '../references.ts';
import { dictionary } from '../tables/dictionaries.ts';
import { functionDefinition } from '../tables/functions.ts';
import { type Definition, start } from '../tables/index.ts';
import { typeDefinition } from '../tables/types.ts';
import { value } from '../values/on-disk.ts';

/** The entries of each table something reaches, by index. */
export interface Reached {
  readonly functions: ReadonlySet<number>;
  readonly types: ReadonlySet<number>;
  readonly constants: ReadonlySet<number>;
  readonly dictionaries: ReadonlySet<number>;
}

export type Table = keyof Reached;

/** A table entry, as one string, so the walk's nodes compare by value. */
export type Node = `${Table}:${number}`;

/** What `definition`'s starts keyed `keys` reach: their entries and their outcome's encoders. */
export function reachedFromStarts(definition: Definition, keys: readonly string[]): Reached {
  const roots = keys.flatMap((key) => {
    const found = definition.starts.find((each) => each.key === key);
    if (found === undefined) {
      throw new Error(`No start is keyed ${key}.`);
    }
    return referencesOf(start, found);
  });
  const reached: Record<Table, Set<number>> = {
    functions: new Set(),
    types: new Set(),
    constants: new Set(),
    dictionaries: new Set(),
  };
  for (const node of nodesReachedFrom(roots, (from) => referencedBy(definition, from))) {
    const [table, index] = partsOf(node);
    reached[table].add(index);
  }
  return reached;
}

/** The table and index `node` names. */
export function partsOf(node: Node): readonly [Table, number] {
  const [table, index] = node.split(':') as [Table, string];
  return [table, Number(index)];
}

export const schemas = {
  functions: functionDefinition,
  types: typeDefinition,
  constants: value,
  dictionaries: dictionary,
};

/** The entries `node`'s entry refers to. */
function referencedBy(definition: Definition, node: Node): readonly Node[] {
  const [table, index] = partsOf(node);
  const entry =
    table === 'functions' ? runOf(definition.functions[index]) : definition[table][index];
  return referencesOf(schemas[table], entry);
}

/** `entry` as a run reads it: without the `body` only `==` reads (the banner). */
export function runOf(entry: Definition['functions'][number] | undefined): unknown {
  if (entry === undefined) {
    return entry;
  }
  const { body: _, ...run } = entry;
  return run;
}

/** The entries `part`, of `schema`, refers to; a module is no entry a start reaches. */
export function referencesOf(
  schema: Parameters<typeof referencesIn>[0],
  part: unknown,
): readonly Node[] {
  return referencesIn(schema, part).flatMap(({ kind, id }) =>
    kind === 'module' ? [] : [`${tableOf[kind]}:${id}` as const],
  );
}

const tableOf = {
  function: 'functions',
  type: 'types',
  constant: 'constants',
  dictionary: 'dictionaries',
} as const satisfies Record<Exclude<ReferenceKind, 'module'>, Table>;
