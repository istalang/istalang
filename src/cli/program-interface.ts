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
import type { DescribedBuild } from '../compiler/compile.ts';
import { keyedTablesOf } from '../definition/run/program-identity.ts';
import { realTime } from '../runtime/clock.ts';
import { seedBytes } from '../runtime/random-draws.ts';

/** The interface `described`, its leaves written by a run of their program. */
export async function programInterface(
  described: DescribedBuild,
): Promise<ReturnType<DescribedBuild['interfaceOf']>> {
  const { leaves } = described;
  if (leaves === undefined) {
    return described.interfaceOf(undefined);
  }
  const [{ startLive }, { compiledInProcess }, { stdNatives }] = await Promise.all([
    import('../runtime/program.ts'),
    import('../runtime/run/compiled/in-process.ts'),
    import('../stdlib/natives.ts'),
  ]);
  const { definition, key, location } = leaves;
  const { end } = await startLive(
    keyedTablesOf({ definition }),
    { natives: stdNatives, clock: realTime, seed: randomBytes(seedBytes) },
    { key },
    { code: compiledInProcess(definition) },
  );
  if (end.kind === 'finished') {
    return described.interfaceOf(end.text);
  }
  const why = end.kind === 'panicked' ? `${end.message}\n${end.trace}` : 'it waited on nothing';
  return {
    kind: 'problems',
    problems: [{ location, message: `writing the exported values failed: ${why}` }],
  };
}
