/**
 * A program as a host's runtime runs it (§17.1): its identity
 * (definition/run/program-identity.ts), which every snapshot of its instances names, whether
 * deployed from a Definition or as a built module (`istalang/live`), with the code its runs execute
 * (../index.ts).
 */

import type { KeyedTables } from '../../../definition/run/run-tables.ts';
import type { CompiledProgram } from '../../run/compiled/instantiation.ts';
import type { Traced } from '../../run/compiled/traces.ts';

/** The program a world runs: the tables its run reads, the hash it is known by, its code. */
export interface WorldProgram extends KeyedTables {
  readonly code: CompiledProgram;
}

/** What tracing reads of `program`: its tables and its code's debug information. */
export function tracedOf({ tables, code }: WorldProgram): Traced {
  return { tables, debug: code.debug };
}
