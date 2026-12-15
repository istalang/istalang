/**
 * Unit tests live beside their code, the scripts' and the FormBuilder example's too; cross-phase
 * tests and inputs live under test/. The include globs encode that layout; a test file outside
 * them never runs.
 *
 * Two projects split the suite for iterating. A sweep (`*.sweep.test.ts`) runs a check over the
 * whole corpus, every program, document or name, and costs seconds. `quick` is what compiler work
 * iterates on: every test but the editor's and the sweeps outside the compiler, which `slow` runs.
 * A run of every project (`npm run test:full`, `verify`) runs both.
 *
 * `quick` runs its files unisolated: the files a worker runs share one module graph, so they parse
 * and check the std modules once (`stdProgramOf`, `checkedAfterStd`) and the compiler stays JIT-warm,
 * which roughly halves the project's CPU time. Module state is therefore shared across files: a
 * test keeps nothing but what it derives from its inputs, nothing that hangs on which files ran
 * before. A sweep too long for one file runs in slices side by side (test/slices.ts).
 *
 * A test's limit, longer than vitest's 5 s since suites of several worktrees run side by side,
 * and the slow tier's, are in test/timeouts.ts; test/limit-reporter.ts warns of a test or hook
 * nearing its limit.
 *
 * `.ista` imports become their text through the same plugin the build uses, so tests see what the
 * package embeds. The package is built before the tests run, so the CLI's end-to-end test always
 * runs the current code.
 *
 * What a test or a benchmark imports from the build (`dist/`) Node loads itself, as an app does,
 * not the module runner, whose export getters cost a call across modules more than the call:
 * editor/language-service/edit.bench.ts times the code that ships.
 */

import { configDefaults, defineConfig } from 'vitest/config';
import { istaTextPlugin } from './scripts/ista-text-plugin.ts';
import { LimitReporter } from './test/limit-reporter.ts';
import { testTimeout } from './test/timeouts.ts';

const tests = [
  'src/**/*.test.ts',
  'test/**/*.test.ts',
  'scripts/**/*.test.ts',
  'examples/FormBuilder/**/*.test.ts',
];

/**
 * FormBuilder's schema type tests are checked by tsc, never run: `form-spec.test.ts` holds forms
 * that must type-check or fail to (test/examples.test.ts).
 */
const typeTests = ['examples/FormBuilder/form-builder/schema/**'];

/** What `slow` runs and `quick` leaves out. */
const slowTests = [
  'src/editor/**/*.test.ts',
  'src/!(compiler)/**/*.sweep.test.ts',
  'test/**/*.sweep.test.ts',
  'scripts/**/*.sweep.test.ts',
];

export default defineConfig({
  plugins: [istaTextPlugin()],
  test: {
    globalSetup: ['scripts/build-before-tests.ts', 'test/updating-setup.ts'],
    server: { deps: { external: [/\/dist\//u] } },
    testTimeout,
    reporters: ['default', new LimitReporter()],
    projects: [
      {
        extends: true,
        test: {
          name: 'quick',
          isolate: false,
          include: tests,
          exclude: [...configDefaults.exclude, ...slowTests, ...typeTests],
        },
      },
      {
        extends: true,
        test: {
          name: 'slow',
          include: slowTests,
          // Benchmarks are quick's, so each runs once.
          benchmark: { include: [] },
        },
      },
    ],
  },
});
