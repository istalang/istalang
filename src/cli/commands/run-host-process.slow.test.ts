/**
 * `ista run --host` as a real process (§17.3): a run whose host holds a promise that never settles
 * must still end, with the documented exit code 1, and one that has its result ends then, whatever
 * timer its `select` left behind. In-process tests can't see this: Node ends a
 * process whose entry awaits something nothing can settle with exit code 13, so the built
 * executable is the thing to run.
 */

import { describe, expect, it } from 'vitest';
import { istaProcess } from '../../../test/built-modules.test-kit.ts';
import { programRunning } from '../../../test/main-runs.test-kit.ts';
import { tempProject as project } from '../../project/project.test-kit.ts';

const nodeWarning = /unsettled top-level await/u;
const hostFailed = /^panic: The host's \/pkg\/main\.bad rejected: x\n/u;
/** How long a run may take to exit once its host gave the answer it waits for, in milliseconds. */
const exitsWithin = 1000;
const mainStuck = /^ista: main waits on nothing that can wake it, at /mu;

/** Runs the built `ista run main.ista --host host.mjs` on `program` and `host`, as a process. */
function runProcess(program: readonly string[], host: readonly string[]) {
  const root = project({
    'main.ista': [...program, ''].join('\n'),
    'host.mjs': ['export default {', ...host, '};', ''].join('\n'),
  });
  return istaProcess(root, 'run', 'main.ista', '--host', 'host.mjs');
}

describe('ista run --host as a process', () => {
  it("ends within a second of its result, not with the timer the host's answer beat", () => {
    const run = runProcess(
      [
        programRunning(
          'String',
          [
            'await select:',
            '  case runtime.delegate answer() as text: text',
            '  case time.delay(1h): "late"',
          ].join('\n'),
          "from '/std/time' import * as time",
          'extern live async fn answer() -> String',
        ),
      ],
      // The host says when it answered, which is when the run has all it waits for.
      [
        "  '/pkg/main.answer()': () => {",
        '    process.stderr.write(String(Date.now()));',
        "    return Promise.resolve('now');",
        '  },',
      ],
    );
    const ended = Date.now();
    expect({ code: run.code, out: run.out }).toEqual({ code: 0, out: '"now"\n' });
    // The hour's timer left standing would hold the process to this test's time limit.
    expect(ended - Number(run.err)).toBeLessThan(exitsWithin);
  });

  it("exits 1, panicking, when the host's promise fails, although another promise never settles", () => {
    const run = runProcess(
      [
        programRunning(
          'Int',
          'const pending = runtime.delegate never()\nawait runtime.delegate bad()',
          'extern live async fn never() -> Int',
          'extern live async fn bad() -> Int',
        ),
      ],
      [
        "  '/pkg/main.never()': () => new Promise(() => {}),",
        "  '/pkg/main.bad()': () => Promise.reject(new Error('x')),",
      ],
    );
    expect(run.err).toMatch(hostFailed);
    expect(run.err).not.toMatch(nodeWarning);
    expect(run.code).toBe(1);
  });

  it("exits 1, saying where main waits, when the host's only promise never settles", () => {
    const run = runProcess(
      [
        programRunning(
          'Int',
          'await runtime.delegate never()',
          'extern live async fn never() -> Int',
        ),
      ],
      ["  '/pkg/main.never()': () => new Promise(() => {}),"],
    );
    expect(run.err).toMatch(mainStuck);
    expect(run.err).not.toMatch(nodeWarning);
    expect(run.code).toBe(1);
  });
});
