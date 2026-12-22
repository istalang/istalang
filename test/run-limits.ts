/**
 * Kills a vitest run past `runLimit`, with every process below it, however it was started (an npm
 * script, or `npx vitest` by hand), so it lives in the config rather than in a wrapper. A test's own
 * limit can't do that: its timer waits in the worker for the very loop that hangs, while this one is
 * the main process's.
 *
 * Workers get SIGKILL, since one in an endless loop never handles a gentler signal, and vitest's own
 * `exit` waits for them. A watching run has no end to be late for, and takes no limit.
 */

import { execFileSync } from 'node:child_process';
import process from 'node:process';
import type { Plugin } from 'vitest/config';
import type { Vitest } from 'vitest/node';

/** What `timeout(1)` answers for a command it stopped. */
export const overLimitCode = 124;

const blanks = /\s+/u;

/** The plugin holding a run to `limit` milliseconds. */
export function runLimitsPlugin(limit: number): Plugin {
  // Vitest calls the hook once per project; a run has one limit.
  const limited = new WeakSet<Vitest>();
  return {
    name: 'run-limits',
    configureVitest({ vitest }) {
      if (limited.has(vitest)) {
        return;
      }
      limited.add(vitest);
      if (!vitest.config.watch) {
        setTimeout(() => stop(vitest, limit), limit).unref();
      }
    },
  };
}

function stop(vitest: Vitest, limit: number): never {
  const running = vitest.state
    .getTestModules()
    .filter((module) => module.state() === 'pending')
    .map((module) => `\n  ${module.relativeModuleId}`);
  process.stderr.write(
    `\nThe run passed its limit of ${limit / 1000} s and was killed (test/run-limits.ts). Still running:${running.join('') || ' no test file'}\n`,
  );
  killDescendants(process.pid);
  process.exit(overLimitCode);
}

/** Kills every process started below `root`, at any depth, and not `root` itself. */
export function killDescendants(root: number): void {
  const parents = execFileSync('ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((line) => line.trim().split(blanks).map(Number));
  const below = [root];
  // `below` grows as it is walked, a level of the tree at a time.
  for (const parent of below) {
    below.push(
      ...parents.flatMap(([pid, of]) => (of === parent && pid !== undefined ? [pid] : [])),
    );
  }
  for (const pid of below.slice(1)) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // It ended since it was listed, as `ps` itself has.
    }
  }
}
