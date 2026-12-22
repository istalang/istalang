/**
 * A program's identity (§17.1), by which a store keeps it and every snapshot of its instances names
 * it: the hash of the canonical text of its run tables and its keys (program-keys.ts),
 * whether a host runs it built or from its Definition, so a snapshot moves between the two, and one
 * identity has one legend.
 *
 * - **The keys count in it even where a module leaves them out,** as one of a program making no
 *   instances does (../analysis/instance-makers.ts): only a deploy to a store reads them.
 * - Known where a Definition is, never by what runs a built module, which carries its own: so
 *   neither the keys nor their format reach a browser that needs neither.
 */

import { memo } from '../../foundation/structures/memo/index.ts';
import { makesInstances } from '../analysis/instance-makers.ts';
import { contentHash } from '../formats/binary-format.ts';
import type { Definition } from '../tables/index.ts';
import { programKeysFormat, programKeysOf } from './program-keys.ts';
import { type KeyedTables, runTablesFormat, runTablesOf } from './run-tables.ts';

const keyed = new WeakMap<Definition, KeyedTables>();

/** The tables a run of `definition` reads, known by the program's identity (the banner). */
export function keyedTablesOf({ definition }: { readonly definition: Definition }): KeyedTables {
  return memo(keyed, definition, () => {
    const read = runTablesOf(definition);
    const keys = programKeysOf(definition);
    const text = `${runTablesFormat.write(read)}${programKeysFormat.write(keys)}`;
    const hash = contentHash(new TextEncoder().encode(text));
    return { tables: read, hash, ...(makesInstances(definition) ? { keys } : {}) };
  });
}
