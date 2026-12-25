/**
 * Unit tests live beside their code, the scripts', the examples' and the site's too; cross-phase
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
 * `quick` runs its files unisolated: the files a worker runs share one module graph, so they import
 * the toolchain and parse the std modules once (`stdProgramOf`) and the compiler stays JIT-warm,
 * which roughly halves its CPU time. Module state is therefore shared across files: a test keeps
 * nothing but what it derives from its inputs, nothing that hangs on which files ran before, and a
 * kit's cleanup goes through test/teardowns.ts, since a hook at its top level would bind to the
 * first file alone.
 *
 * `slow` gives each file a process of its own. A worker keeps what the kits of every file it ran
 * derived (a checked corpus, an editor's server, swept subjects), and a slow file's are large:
 * sharing workers, their heaps grew file after file past V8's limit, and the tier lost two workers
 * in one run (2026-12-25). Alone, the largest file ends at 2.4 GB, and seven of the largest took
 * 408 s where they took 551 s sharing one worker, which died on the seventh: what sharing saves an
 * import, it loses to collecting a heap that only grows. A sweep too long for one file runs in
 * slices side by side (test/slices.ts).
 *
 * A worker's heap has a stated limit, the same on every machine (`heapLimit`): a file or a tier
 * that outgrows it fails there, and test/unfinished-reporter.ts fails the run naming what the dead
 * worker left, which vitest's summary counts nowhere.
 *
 * A test's limit, longer than vitest's 5 s since suites of several worktrees run side by side,
 * and the long one, are in test/timeouts.ts; test/limit-reporter.ts warns of a test or hook
 * nearing its limit.
 *
 * A run is held to a share of the machine, since several worktrees run their suites side by side: at
 * most `maxWorkers` files at once, where vitest would take all cores but one, and killed past
 * `runLimit` (test/run-limits.ts). A run alone on the machine may ask for more (`--maxWorkers 8`).
 *
 * A day's run saves what a night's (`npm run test:nightly`) spends: test/nightly.ts. A night alone runs, in `quick`, the
 * tests needing a server of their own (`*.nightly.test.ts`): the ORM example's, on a real Postgres. By hand:
 * `ISTA_NIGHTLY=1 npx vitest run --project quick examples/orm`.
 *
 * A run needs its checkout's own install, or it would test another checkout's build of the package
 * (scripts/own-install.ts): the config refuses a checkout without one, whichever way vitest started.
 *
 * `.ista` imports become their text through the same plugin the build uses, so tests see what the
 * package embeds. `slow` builds the package before its tests run, so what runs the build always runs
 * the current code; `quick` builds nothing: a quick test asking for the build fails, naming the
 * tier it belongs to (test/built-modules.test-kit.ts), and the package imported by its name, as an
 * example imports it, is its sources (test/package-sources.ts).
 *
 * What a test or a benchmark imports from the build (`dist/`) Node loads itself, as an app does,
 * not the module runner, whose export getters cost a call across modules more than the call:
 * editor/language-service/edit.bench.ts times the code that ships. Benchmarks time the build, so
 * they are `slow`'s.
 */

import { configDefaults, defineConfig } from 'vitest/config';
import { istaTextPlugin } from './scripts/ista-text-plugin.ts';
import { requireOwnInstall, thisCheckout } from './scripts/own-install.ts';
import { LimitReporter } from './test/limit-reporter.ts';
import { isNightly } from './test/nightly.ts';
import { packageSources } from './test/package-sources.ts';
import { randomRunsPlugin } from './test/random-runs.ts';
import { runLimitsPlugin } from './test/run-limits.ts';
import { nightlyRunLimit, runLimit, testTimeout } from './test/timeouts.ts';
import { UnfinishedReporter } from './test/unfinished-reporter.ts';

const tests = [
  'src/**/*.test.ts',
  'test/**/*.test.ts',
  'scripts/**/*.test.ts',
  // An example's React views are tested as they are written, in `.tsx`.
  'examples/**/*.test.{ts,tsx}',
  'website/**/*.test.ts',
];

/**
 * FormBuilder's schema type tests are checked by tsc, never run: `form-spec.test.ts` holds forms
 * that must type-check or fail to (test/examples/form-builder.slow.test.ts).
 */
const typeTests = ['examples/FormBuilder/form-builder/schema/**'];

const anyTest = /\*\.test\.(?<extension>ts|\{ts,tsx\})$/u;

/** What `slow` runs and `quick` leaves out (the banner). */
const slowTests = [
  'src/editor/**/*.test.ts',
  ...tests.map((pattern) => pattern.replace(anyTest, '*.{sweep,slow}.test.$<extension>')),
];

const nightlyTests = tests.map((pattern) =>
  pattern.replace(anyTest, '*.nightly.test.$<extension>'),
);

/** What a day's run leaves out of both projects. */
const leftToNight = isNightly ? [] : nightlyTests;

requireOwnInstall(thisCheckout);

/**
 * A worker's old-space limit, in megabytes. `quick`: its workers peaked at 2.9 GB resident over the
 * 160 files each ran (2026-12-25). `slow`: the largest file alone ends at 2.4 GB.
 */
const heapLimit = { quick: 6144, slow: 4096 };

/** The arguments giving a worker the heap limit `megabytes`. */
function heapOf(megabytes: number): string[] {
  return [`--max-old-space-size=${megabytes}`];
}

export default defineConfig({
  plugins: [
    istaTextPlugin(),
    randomRunsPlugin(),
    runLimitsPlugin(isNightly ? nightlyRunLimit : runLimit),
  ],
  test: {
    server: { deps: { external: [/\/dist\//u] } },
    testTimeout,
    maxWorkers: 4,
    setupFiles: ['test/teardowns-setup.ts'],
    // A sweep's test titled by a file names it whole, as `-t` must match it.
    taskTitleValueFormatTruncate: 0,
    reporters: ['default', new LimitReporter(), new UnfinishedReporter()],
    projects: [
      {
        extends: true,
        test: {
          name: 'quick',
          isolate: false,
          execArgv: heapOf(heapLimit.quick),
          // No build to import: the package's name is its sources (test/package-sources.ts).
          alias: [...packageSources()],
          // Each project hands its workers whether the run updates what tests record (-u).
          globalSetup: ['test/updating-setup.ts'],
          include: tests,
          exclude: [...configDefaults.exclude, ...slowTests, ...typeTests, ...leftToNight],
          benchmark: { include: [] },
        },
      },
      {
        extends: true,
        test: {
          name: 'slow',
          isolate: true,
          execArgv: heapOf(heapLimit.slow),
          globalSetup: [
            'scripts/build-before-tests.ts',
            'test/updating-setup.ts',
            'test/corpus-setup.ts',
          ],
          include: slowTests,
          exclude: [...configDefaults.exclude, ...leftToNight],
        },
      },
    ],
  },
});
