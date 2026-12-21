/**
 * The tables a Definition is made of, as shapes only. ../definition.ts adds the checks that span
 * tables (../validation/), which need this shape without depending back on it.
 *
 * - A module carries its line starts: the runtime never sees source text, yet turns spans into
 *   locations for `Error.trace` (§12), a panic's trace, `waitingAt()` (§18) and the operator.
 * - **A start** is what a host may start by key (§17.3): a code entry lowering wrote around the
 *   function, which decodes the arguments from JSON and calls it, giving what it gives, an async
 *   one's future unawaited, so the runtime runs a start as any call; its `encode` instance writes
 *   the outcome as JSON once it settles (docs/arch/boundary.md).
 * - **What the program is for** is one of two shapes: a program, with the start a host starts
 *   naming none (`main`'s) and the loop serving the jobs of the instances it drives (§14) when it
 *   delegates; or a test build (§18), with every `@Suite` and the testing module's code listing a
 *   suite's tests and running one.
 */

import { z } from 'zod';
import { offset } from '../operands.ts';
import { functionId } from '../table-ids.ts';
import { value } from '../values/on-disk.ts';
import { dictionary } from './dictionaries.ts';
import { functionDefinition } from './functions.ts';
import { instanceReference } from './instance-reference.ts';
import { typeDefinition } from './types.ts';

export const sourceModule = z.strictObject({
  /** The module id the resolver produced. */
  id: z.string(),
  /** The UTF-16 offset where each line starts; the first is 0. */
  lineStarts: z.array(offset).min(1),
});

/**
 * A function a host may start: the entry calling it with its arguments decoded from `Json`, which
 * gives what it gives, an async one's future unawaited; the entry encoding its outcome as `Json`,
 * which a runtime calls as the outcome settles, with no wait between; its target, the instance a
 * function value of it runs, by which `runtime.keyOf` finds the start (runtime/run/start-keys.ts), a
 * shared entry's instance by its dictionary, so instances whose code folded stay apart;
 * and where it runs (§17.3): live or simple code as a `run` of its own, ista code called into a
 * `context`. Stored, not derived: a plain `ista fn`'s entry is simple code, as an unmarked one's is.
 */
export const start = z.strictObject({
  key: z.string(),
  function: functionId,
  encode: instanceReference,
  target: instanceReference,
  runs: z.enum(['run', 'context']),
});

const program = z.strictObject({
  kind: z.literal('program'),
  /** The key of the start a host starts naming none: `main`'s, when the program has one. */
  main: z.string().optional(),
  jobServer: functionId.optional(),
  /**
   * Set where the program can make an instance, a context's or one spawned, whose snapshots
   * another build may read: what only such a reader needs is in no other program's build.
   */
  persists: z.literal(true).optional(),
});

const tests = z.strictObject({
  kind: z.literal('tests'),
  list: functionId,
  run: functionId,
  suites: z.array(z.strictObject({ title: z.string(), function: functionId })),
});

const purpose = z.discriminatedUnion('kind', [program, tests]);

export type Purpose = z.output<typeof purpose>;

export type Start = z.output<typeof start>;

/** Whether a test may rebind any function of a Definition built for `purpose` (§18): one run by tests. */
export function rebindsFunctions({ kind }: Purpose): boolean {
  return kind === 'tests';
}

export const tables = z.strictObject({
  modules: z.array(sourceModule),
  types: z.array(typeDefinition),
  functions: z.array(functionDefinition),
  /**
   * Each function's key number (../keys/key-numbers.ts), by its index, no two alike. `typeKeys` and
   * `dictionaryKeys` are the same for types and dictionaries.
   */
  functionKeys: z.array(z.bigint()),
  typeKeys: z.array(z.bigint()),
  dictionaryKeys: z.array(z.bigint()),
  constants: z.array(value),
  /** What each instantiation of a shared entry reads where its instances differ (dictionaries.ts). */
  dictionaries: z.array(dictionary),
  starts: z.array(start),
  purpose,
});

/** The whole compiled program (../definition.ts): its tables, referring to each other by index. */
export type Definition = z.output<typeof tables>;

/** The tables a Definition's keys are, which numbering by key writes last (`keyTables`). */
export type KeyTable = 'functionKeys' | 'typeKeys' | 'dictionaryKeys';

/** A mask of the key tables, to leave them out of a schema of the tables before numbering. */
export const keyTables = {
  functionKeys: true,
  typeKeys: true,
  dictionaryKeys: true,
} as const satisfies Record<KeyTable, true>;

/** A Definition before it is numbered by key. */
export type UnnumberedDefinition = Omit<Definition, KeyTable>;
