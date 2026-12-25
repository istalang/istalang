/**
 * How long a test may take: the default limit, or the long one. Suites of several worktrees run
 * side by side: measured at a load of about 20 on 12 cores, a test takes four to five times what it
 * takes alone, and every test took less than a third of its limit. A test passing a third under
 * that load is made faster, split, or given the long limit when its work is of that kind;
 * test/limit-reporter.ts warns of one. Which project runs a test, quick or slow, is its file's name
 * (vitest.config.ts), not its limit.
 *
 * A hook takes the limit of the tests it sets up: its work is theirs, shared.
 */

import { dailyOneIn, isNightly } from './nightly.ts';

/** How much longer a night's test may take, which draws every case a day's draws a share of. */
const nightly = isNightly ? dailyOneIn : 1;

/** The share of its limit a test may take under load. */
export const nearLimitShare = 1 / 3;

/** Every test's limit (vitest.config.ts). */
export const testTimeout = 20_000 * nightly;

/**
 * The limit of a test whose work is a whole toolchain's over many programs: compiling, checking or
 * running program after program, a property over corpus or std modules, an editor server checking
 * the corpus, the package manager over Git repositories, or bundling the live entry; and of a child
 * process a test waits on, a whole toolchain started afresh. The longest took 44 s under that load.
 */
export const longTestTimeout = 120_000 * nightly;

/**
 * A whole run's limit, its build included, past which it is killed (test/run-limits.ts). It is a
 * backstop for a run stuck outside any test, where no test's limit nor the hang watch
 * (test/hang-watch.ts) reaches: nothing else should end a run. So it is sized for the slow tier
 * under the heaviest load measured, eight agents building and testing beside it (a load of 23 to
 * 80 on 12 cores, 2026-12-25): 1,612 s, where the quick tier took 246 s and a quiet machine needs
 * about a third of either. A limit near the tier's own time kills good runs on a busy machine, and
 * each one costs the whole run again.
 */
export const runLimit = 2_400_000;

/**
 * `runLimit` of a night's run (test/nightly.ts), which spends all that a day's saves: as many times
 * a day's limit as it was when both were set.
 */
export const nightlyRunLimit = 6 * runLimit;
