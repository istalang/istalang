/**
 * What a Definition's starts reach: every function, type, constant and dictionary a path of
 * references leads to, a function only named as a value too; what a start may call is ./calls.ts's.
 * A test's oracle (the corpus sweep's `reachedOf`, the benchmarks' and folding's tests): no build
 * reads it, as lowering narrows a build to its starts as it lowers them.
 *
 * References are found by walking each table's schema (./nodes.ts), so a reference a new
 * instruction or table field makes is followed as it is declared. An entry's `body` is not: it only
 * names its family's entry of least key, whose closures `==` reads alike (§6.4), and which entry
 * that is follows the names of its instances' types. Followed, it counts an instance no start runs,
 * and renaming a type changes the count; a program built for the starts alone names one of its own.
 */

import { nodesReachedFrom } from '../../../foundation/structures/graphs/reachable.ts';
import { type Definition, start } from '../../tables/index.ts';
import {
  entryAt,
  type Node,
  nodesOf,
  partsOf,
  referencesOf,
  runOf,
  schemas,
  startKeyed,
  type Table,
} from './nodes.ts';

/** The entries of each table something reaches, by index. */
export type Reached = { readonly [T in Table]: ReadonlySet<number> };

/** What `definition`'s starts keyed `keys` reach: their entries and their outcome's encoders. */
export function reachedFromStarts(definition: Definition, keys: readonly string[]): Reached {
  const roots = keys.flatMap((key) => nodesOf(referencesOf(start, startKeyed(definition, key))));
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

/** The entries `node`'s entry refers to. */
function referencedBy(definition: Definition, node: Node): readonly Node[] {
  const [table, index] = partsOf(node);
  const entry =
    table === 'functions'
      ? runOf(entryAt(definition, table, index))
      : entryAt(definition, table, index);
  return nodesOf(referencesOf(schemas[table], entry));
}
