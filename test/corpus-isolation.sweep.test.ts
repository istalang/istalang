/**
 * A module reports what its own program loads, never what an unrelated module of its project
 * declares: a conformance module, diagnosed inside one project of every module of the tree, as an
 * editor or `ista check` there diagnoses it, reports what its markers name, as it does batched with
 * its chapter (conformance/harness/chapter.ts), so batching a case never changes what it shows.
 *
 * The project loads every module, so each sampled module sits beside all the others; only each
 * chapter's sample is diagnosed (conformance/harness/sample.ts), each module on its own, as an
 * editor asks per document: checking the whole tree is the cost a run can't afford under load.
 */

import { describe, expect, it } from 'vitest';
import { diagnoseModule } from '../src/compiler/compile.ts';
import { idOf, programOf } from '../src/compiler/program/program.test-kit.ts';
import type { Program } from '../src/compiler/program/program.ts';
import { testSideRunner } from '../src/runtime/host/side-program.test-kit.ts';
import { stdEnvironment } from '../src/stdlib/stdlib-loader.ts';
import { sampledByChapter } from './conformance/harness/sample.ts';
import { fitOf, markedIn } from './conformance/harness/stated.ts';
import { conformanceFiles, conformanceModules, moduleKeyOf } from './conformance/harness/tree.ts';
import { longTestTimeout } from './timeouts.ts';

let loaded: Program | undefined;

/** The project of every module of the tree, loaded once, by the first test that asks. */
function project(): Program {
  loaded ??= programOf(conformanceModules, {
    ...stdEnvironment(),
    roots: Object.keys(conformanceModules),
    sideRunner: testSideRunner,
  });
  return loaded;
}

describe('a conformance module inside the project of every module of the tree', () => {
  it.each(sampledByChapter(conformanceFiles))(
    '$name reports what it marks',
    { timeout: longTestTimeout },
    ({ name, markers }) => {
      const reported = markedIn(diagnoseModule(project(), idOf(moduleKeyOf(name))));
      expect(fitOf(markers.matched, reported)).toEqual({ unmarked: [], unmatched: [] });
    },
  );
});
