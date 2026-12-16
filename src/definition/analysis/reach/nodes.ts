/**
 * A Definition's table entries as the nodes of the graphs its starts may call (./calls.ts) and
 * reach (./reached.test-kit.ts) through: an entry by table and index, what it refers to found by its table's
 * schema (../../references.ts), each reference saying whether it only names what a function value
 * runs, and a start found by key.
 */

import { memo } from '../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { type Operands, operandsOf } from '../../instructions/instruction.ts';
import { type ReferenceKind, referencesIn } from '../../references.ts';
import { dictionary } from '../../tables/dictionaries.ts';
import {
  type CodeFunction,
  type FunctionDefinition,
  functionDefinition,
} from '../../tables/functions.ts';
import type { Definition, Start } from '../../tables/index.ts';
import { typeDefinition } from '../../tables/types.ts';
import { value } from '../../values/on-disk.ts';

export type Table = 'functions' | 'types' | 'constants' | 'dictionaries';

/** A table entry, as one string, so a walk's nodes compare by value. */
export type Node = `${Table}:${number}`;

/** A reference to `node`, and whether it only names what a function value runs. */
export interface NodeReference {
  readonly node: Node;
  readonly naming: boolean;
}

export const schemas = {
  functions: functionDefinition,
  types: typeDefinition,
  constants: value,
  dictionaries: dictionary,
};

/** The table and index `node` names. */
export function partsOf(node: Node): readonly [Table, number] {
  const [table, index] = node.split(':') as [Table, string];
  return [table, Number(index)];
}

/** The entry of `table` at `index`, which a reference names, so it is there; a constant may be `null`. */
export function entryAt<T extends Table>(
  definition: Definition,
  table: T,
  index: number,
): Definition[T][number] {
  const entries: Definition[T] = definition[table];
  if (index >= entries.length) {
    unreachable(`A reference names ${table} ${String(index)}, absent.`);
  }
  return entries[index] as Definition[T][number];
}

/**
 * A function entry as a run reads it: without the `body`, which only `==` reads, naming its
 * family's entry of least key (./reached.test-kit.ts).
 */
export function runOf(entry: FunctionDefinition): Omit<FunctionDefinition, 'body'> {
  const { body: _, ...run } = entry;
  return run;
}

/** The start keyed `key`. */
export function startKeyed(definition: Definition, key: string): Start {
  const found = definition.starts.find((each) => each.key === key);
  if (found === undefined) {
    throw new Error(`No start is keyed ${key}.`);
  }
  return found;
}

/**
 * The entries of `kinds` `part`, of `schema`, refers to, as often as it does; a module is no entry
 * a start reaches.
 */
export function referencesOf(
  schema: Parameters<typeof referencesIn>[0],
  part: unknown,
  kinds: readonly Exclude<ReferenceKind, 'module'>[] = Object.keys(
    tableOf,
  ) as (keyof typeof tableOf)[],
): readonly NodeReference[] {
  return referencesIn(schema, part, kinds).map(({ kind, id, naming }) => ({
    node: `${tableOf[kind]}:${id}`,
    naming,
  }));
}

/** The entries `references` refer to, whatever their role. */
export function nodesOf(references: readonly NodeReference[]): readonly Node[] {
  return references.map(({ node }) => node);
}

const tableOf = {
  function: 'functions',
  type: 'types',
  constant: 'constants',
  dictionary: 'dictionaries',
} as const satisfies Record<Exclude<ReferenceKind, 'module'>, Table>;

const operandCaches = new WeakMap<CodeFunction, readonly Operands[]>();

/** What each of `entry`'s instructions refers to, read once. */
export function operandsIn(entry: CodeFunction): readonly Operands[] {
  return memo(operandCaches, entry, () => entry.instructions.map(operandsOf));
}
