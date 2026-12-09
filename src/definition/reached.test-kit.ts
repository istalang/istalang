/**
 * What a Definition's starts reach: every function, type, constant and dictionary a path of
 * references leads to, for a measurement of what a program narrowed to those starts would ship.
 *
 * References are found by walking each table's schema (references.ts), so a reference a new
 * instruction or table field makes is followed as it is declared. A closure's `body` is followed
 * too, though it only names the entry whose closures `==` reads alike.
 */

import { nodesReachedFrom } from '../foundation/structures/graphs/reachable.ts';
import { type ReferenceKind, referencesIn } from './references.ts';
import { dictionary } from './tables/dictionaries.ts';
import { functionDefinition } from './tables/functions.ts';
import { type Definition, start } from './tables/index.ts';
import { typeDefinition } from './tables/types.ts';
import { value } from './values/on-disk.ts';

/** The entries of each table something reaches, by index. */
export interface Reached {
  readonly functions: ReadonlySet<number>;
  readonly types: ReadonlySet<number>;
  readonly constants: ReadonlySet<number>;
  readonly dictionaries: ReadonlySet<number>;
}

type Table = keyof Reached;

/** A table entry, as one string, so the walk's nodes compare by value. */
type Node = `${Table}:${number}`;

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
    const [table, index] = node.split(':') as [Table, string];
    reached[table].add(Number(index));
  }
  return reached;
}

const schemas = {
  functions: functionDefinition,
  types: typeDefinition,
  constants: value,
  dictionaries: dictionary,
};

/** The entries `node`'s entry refers to. */
function referencedBy(definition: Definition, node: Node): readonly Node[] {
  const [table, at] = node.split(':') as [Table, string];
  return referencesOf(schemas[table], definition[table][Number(at)]);
}

/** The entries `part`, of `schema`, refers to; a module is no entry a start reaches. */
function referencesOf(schema: Parameters<typeof referencesIn>[0], part: unknown): readonly Node[] {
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
