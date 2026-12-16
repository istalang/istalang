/**
 * Unit tests live beside their code, the scripts' and the FormBuilder example's too; cross-phase
 * tests and inputs live under test/. The include globs encode that layout; a test file outside
 * them never runs.
 *
 * Two projects split the suite for iterating, by a file's name. `quick` is what work iterates on:
 * every test running in-process on its own inputs. `slow` runs the rest, each costing seconds:
 *
 * - a sweep (`*.sweep.test.ts`), a check over the whole corpus, every program, document or name;
 * - slow-tier work (`*.slow.test.ts`): the build run as users run it, Git
 *   repositories on disk, a whole example app;
 * - the editor's tests.
 *
 * A run of every project (`npm run test:full`, `verify`) runs both.
 *
 * Both projects run their files unisolated: the files a worker runs share one module graph, so they
 * import the toolchain and parse the std modules once (`stdProgramOf`) and the compiler stays
 * JIT-warm, which roughly halves quick's CPU time. Module state is therefore shared across files: a
 * test keeps nothing but what it derives from its inputs, nothing that hangs on which files ran
 * before, and a kit's cleanup goes through test/teardowns.ts, since a hook at its top level would
 * bind to the first file alone. A sweep too long for one file runs in slices side by side
 * (test/slices.ts).
 *
 * A test's limit, longer than vitest's 5 s since suites of several worktrees run side by side,
 * and the long one, are in test/timeouts.ts; test/limit-reporter.ts warns of a test or hook
 * nearing its limit.
 *
 * `.ista` imports become their text through the same plugin the build uses, so tests see what the
 * package embeds. `slow` builds the package before its tests run, so what runs the build always runs
 * the current code; `quick` builds nothing, and a quick test asking for the build fails, naming the
 * tier it belongs to (test/built-modules.test-kit.ts).
 *
 * What a test or a benchmark imports from the build (`dist/`) Node loads itself, as an app does,
 * not the module runner, whose export getters cost a call across modules more than the call:
 * editor/language-service/edit.bench.ts times the code that ships. Benchmarks time the build, so
 * they are `slow`'s.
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
 * that must type-check or fail to (test/examples.slow.test.ts).
 */
const typeTests = ['examples/FormBuilder/form-builder/schema/**'];

const anyTest = /\*\.test\.ts$/u;

/** What `slow` runs and `quick` leaves out (the banner). */
const slowTests = [
  'src/editor/**/*.test.ts',
  ...tests.map((pattern) => pattern.replace(anyTest, '*.{sweep,slow}.test.ts')),
];

export default defineConfig({
  plugins: [istaTextPlugin()],
  test: {
    server: { deps: { external: [/\/dist\//u] } },
    testTimeout,
    isolate: false,
    setupFiles: ['test/teardowns-setup.ts'],
    // A sweep's test titled by a file names it whole, as `-t` must match it.
    taskTitleValueFormatTruncate: 0,
    reporters: ['default', new LimitReporter()],
    projects: [
      {
        extends: true,
        test: {
          name: 'quick',
          // Each project hands its workers whether the run updates what tests record (-u).
          globalSetup: ['test/updating-setup.ts'],
          include: tests,
          exclude: [...configDefaults.exclude, ...slowTests, ...typeTests],
          benchmark: { include: [] },
        },
      },
      {
        extends: true,
        test: {
          name: 'slow',
          globalSetup: ['scripts/build-before-tests.ts', 'test/updating-setup.ts'],
          // A worker keeps what the kits of every file it ran derived (the corpus program, the
          // swept subjects): measured up to 3.1 GB, near V8's default old space of 4 GB.
          execArgv: ['--max-old-space-size=8192'],
          include: slowTests,
        },
      },
    ],
  },
});
