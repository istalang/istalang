/**
 * A module reports what its own program loads, never what an unrelated module of its project
 * declares: every conformance module, diagnosed inside one project of every module of the tree, as
 * an editor or `ista check` there diagnoses it, reports what its markers name, as it does batched
 * with its chapter (conformance/harness/chapter.ts), so batching a case never changes what it shows.
 *
 * The project is checked whole once, which is long-limit work.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { diagnose, type ModuleDiagnostics } from '../src/compiler/compile.ts';
import type { ModuleId } from '../src/compiler/program/module-ids.ts';
import { idOf, programOf } from '../src/compiler/program/program.test-kit.ts';
import { stdEnvironment } from '../src/stdlib/stdlib-loader.ts';
import { fitOf, markedIn } from './conformance/harness/stated.ts';
import { conformanceFiles, conformanceModules, moduleKeyOf } from './conformance/harness/tree.ts';
import { longTestTimeout } from './timeouts.ts';

describe('a conformance module inside the project of every module of the tree', () => {
  let project: ReadonlyMap<ModuleId, ModuleDiagnostics> = new Map();
  beforeAll(() => {
    project = diagnose(
      programOf(conformanceModules, {
        ...stdEnvironment(),
        roots: Object.keys(conformanceModules),
      }),
    );
  }, longTestTimeout);

  it.each(conformanceFiles)('$name reports what it marks', ({ name, markers }) => {
    const diagnosed = project.get(idOf(moduleKeyOf(name)));
    const reported = diagnosed === undefined ? undefined : markedIn(diagnosed);
    expect(reported && fitOf(markers.matched, reported)).toEqual({
      unmarked: [],
      unmatched: [],
    });
  });
});
