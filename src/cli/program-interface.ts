/**
 * A built program's interface (`ista build --interface`, definition/formats/interface.ts): the
 * compilation describes it and assembles it; the build runs the one thing only a run can give, the
 * JSON each exported value's leaves are written as, by their own codecs, in one run of the leaves'
 * program, so no part's JSON is spelled twice.
 *
 * The leaves' program runs once, in process, on the std's natives and no host's: every leaf is a
 * value compile time computed, so writing it calls no extern.
 */

import { randomBytes } from 'node:crypto';
import type { DescribedCompilation } from '../compiler/compile.ts';
import type { JsonSchema } from '../definition/formats/interface.ts';
import { keyedTablesOf } from '../definition/tables/run-tables.ts';
import { realTime } from '../runtime/clock.ts';
import { seedBytes } from '../runtime/random-draws.ts';

type Described = Extract<DescribedCompilation, { readonly kind: 'described' }>;

/** The interface of `compilation`'s program, its leaves written by a run of their program. */
export async function programInterface(
  compilation: Described,
): Promise<ReturnType<Described['interfaceOf']>> {
  const { leaves } = compilation;
  const written = leaves === undefined ? { leaves: [] } : await leavesOf(leaves);
  return 'problem' in written
    ? { kind: 'problems', problems: [written.problem] }
    : compilation.interfaceOf(written.leaves);
}

/** The JSON of each leaf, as its codec wrote it; or why the leaves' program didn't give them. */
async function leavesOf({
  definition,
  count,
  key,
}: NonNullable<Described['leaves']>): Promise<
  | { readonly leaves: readonly JsonSchema[] }
  | { readonly problem: { readonly location: string; readonly message: string } }
> {
  const [{ startLive }, { compiledInProcess }, { stdNatives }] = await Promise.all([
    import('../runtime/program.ts'),
    import('../runtime/run/compiled/in-process.ts'),
    import('../stdlib/natives.ts'),
  ]);
  const { end } = await startLive(
    keyedTablesOf({ definition }),
    { natives: stdNatives, clock: realTime, seed: randomBytes(seedBytes) },
    { key },
    { code: compiledInProcess(definition) },
  );
  if (end.kind !== 'finished') {
    const message = end.kind === 'panicked' ? end.message : 'it waited on nothing';
    return {
      problem: { location: key, message: `writing the exported values failed: ${message}` },
    };
  }
  // A lone leaf is given alone, any other count as a tuple, an array (constant-leaves.ts).
  const outcome = JSON.parse(end.text) as JsonSchema;
  return { leaves: count === 1 ? [outcome] : (outcome as JsonSchema[]) };
}
