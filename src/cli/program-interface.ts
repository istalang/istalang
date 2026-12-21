/**
 * A built program's interface (`ista build --interface`, definition/formats/interface.ts): the
 * compilation describes it and assembles it; the build runs the one thing only a run can give, the
 * JSON each exported value's leaves are written as, by their own codecs, in one run of its side
 * program (definition/runs/side-programs.ts), so no part's JSON is spelled twice.
 *
 * The side program runs in process on the build's runner (compile-entry.ts `loadedSideRunner`), as a constant's call
 * does: every leaf is a value compile time computed, so writing it calls no extern.
 */

import type { DescribedBuild } from '../compiler/compile.ts';
import type { LiveEnd } from '../definition/runs/live-ends.ts';
import type { SideProgramRunner } from '../definition/runs/side-programs.ts';
import { failureMessage } from '../foundation/language/failure-messages.ts';

/** The interface `described`, its leaves written by a run of their side program on `runner`. */
export function programInterface(
  described: DescribedBuild,
  runner: SideProgramRunner,
): ReturnType<DescribedBuild['interfaceOf']> {
  const { leaves } = described;
  if (leaves === undefined) {
    return described.interfaceOf(undefined);
  }
  const ends = runner.run(leaves.program);
  // Every leaf is a codec's call, so its end carries its JSON.
  const texts = ends.flatMap((end) =>
    end.kind === 'finished' && end.encoded !== undefined ? [end.encoded.text] : [],
  );
  const failed = ends.find((end) => end.kind !== 'finished');
  if (failed === undefined) {
    return described.interfaceOf(texts);
  }
  return {
    kind: 'problems',
    problems: [
      { location: leaves.location, message: `writing the exported values failed: ${why(failed)}` },
    ],
  };
}

/** Why a leaf's run didn't finish. */
function why(end: Exclude<LiveEnd, { kind: 'finished' }>): string {
  return end.kind === 'failed'
    ? `${failureMessage(end.failure)}\n${end.failure.trace}`
    : 'it waited on nothing';
}
