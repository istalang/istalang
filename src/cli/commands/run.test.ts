/**
 * `ista run` end to end, through the CLI in-process, on real time: what it prints, logs and
 * reports (how every corpus program ends on real time is the corpus sweep's, test/sweep; a run
 * resumed on its store is run.slow.test.ts's).
 */

import { describe, expect, it } from 'vitest';
import { programRunning, runtimeImport } from '../../../test/main-runs.test-kit.ts';
import { subsetOutcome, subsetSource } from '../../../test/subset.ts';
import { tempProject as project } from '../../project/project.test-kit.ts';
import { ista } from '../cli.test-kit.ts';

/** The start of an ISO 8601 time, as a log record's is written (§17.3). */
const isoTime = /^\d{4}-\d{2}-\d{2}T/u;

describe('ista run', () => {
  it('runs the program the hand-written subset Definition was written from', async () => {
    const run = await ista(project({ 'main.ista': subsetSource }), 'run', 'main.ista');
    expect(run).toEqual({ code: 0, out: `${subsetOutcome}\n`, err: '' });
  });

  it('prints a struct outcome as an object keyed by field name', async () => {
    const text = programRunning(undefined, 'P{y: "b", x: 1}', 'struct P { x: Int, y: String }');
    const run = await ista(project({ 'main.ista': text }), 'run', 'main.ista');
    expect(run).toEqual({ code: 0, out: '{"x":1,"y":"b"}\n', err: '' });
  });

  it.each(['live async fn main(): ()', 'live async fn main() -> Unit: ()'])(
    'prints nothing for a main giving no value: %s',
    async (text) => {
      const run = await ista(project({ 'main.ista': `${text}\n` }), 'run', 'main.ista');
      expect(run).toEqual({ code: 0, out: '', err: '' });
    },
  );

  it('prints null for a none', async () => {
    const text = 'live async fn main() -> Int?: none\n';
    const run = await ista(project({ 'main.ista': text }), 'run', 'main.ista');
    expect(run).toEqual({ code: 0, out: 'null\n', err: '' });
  });

  it('prints a float JSON cannot hold as null, as JavaScript does', async () => {
    const text = programRunning(undefined, '1e308 * 10.0');
    const run = await ista(project({ 'main.ista': text }), 'run', 'main.ista');
    expect(run).toEqual({ code: 0, out: 'null\n', err: '' });
  });

  it('writes each committed log record to the error stream as a line of JSON', async () => {
    const text = programRunning(
      'Int',
      'log.warn("careful", struct{n: 2})\n1',
      "from '/std/log' import * as log",
    );
    const run = await ista(project({ 'main.ista': text }), 'run', 'main.ista');
    expect(run.out).toBe('1\n');
    expect(JSON.parse(run.err) as unknown).toEqual({
      fields: { n: 2 },
      instance: expect.any(String) as unknown,
      level: 'warn',
      message: 'careful',
      time: expect.stringMatching(isoTime) as unknown,
    });
  });

  it('reports warnings on the error stream and still runs', async () => {
    const run = await ista(
      project({
        'main.ista': programRunning(undefined, 'let x = 1\nx'),
      }),
      'run',
      'main.ista',
    );
    expect(run.code).toBe(0);
    expect(run.out).toBe('1\n');
    expect(run.err).toContain('warning 5009:');
  });

  it('runs nothing when the program has errors, reporting them', async () => {
    const run = await ista(
      project({
        'main.ista': programRunning(undefined, '1 - "a"'),
      }),
      'run',
      'main.ista',
    );
    expect(run.code).toBe(1);
    expect(run.out).toBe('');
    expect(run.err).toContain("main.ista:4:3: error 5016: '-' isn't defined for Int and String.");
  });

  it.each([
    ['no main at all', 'fn helper() -> Int: 1\n'],
    ['a generic main', 'live async fn main<T>() -> T?: none\n'],
    ['a main that is not async', 'fn main() -> Int: 1\n'],
    ['a main that takes a number', 'live async fn main(n: Int): n\n'],
    ['a main that takes a list of numbers', 'live async fn main(ns: Array<Int>): 1\n'],
    [
      'a main that takes more than its arguments',
      'live async fn main(a: Array<String>, b: Int = 1): b\n',
    ],
    ['a main that collects its arguments', 'live async fn main(...args: Array<String>): 1\n'],
    [
      'a main that takes its arguments by reference',
      'live async fn main(args: &Array<String>): 1\n',
    ],
    ['an ista main', 'ista async fn main() -> Int: 1\n'],
  ])('refuses an entry with %s', async (_case, text) => {
    const run = await ista(project({ 'main.ista': text }), 'run', 'main.ista');
    expect(run).toEqual({
      code: 1,
      out: '',
      err: "ista: main.ista declares no 'live async fn main()' or 'main(args: Array<String>)'.\n",
    });
  });

  it('reports a spawned instance that panics on the error stream and exits 1 (§17.1)', async () => {
    // The spawned one starts and panics well before `main` ends, however busy the machine.
    const text = programRunning(
      'Int',
      ['spawn bad()', 'await time.delay(500ms)', '42'].join('\n'),
      "from '/std/time' import * as time",
      'ista async fn bad(): panic("spawned boom")',
    );
    const run = await ista(project({ 'main.ista': text }), 'run', 'main.ista');
    expect(run.code).toBe(1);
    expect(run.err).toContain('spawned boom');
  });

  it('reports a spawned instance that panics while the runtime serves its jobs (§17.1)', async () => {
    // The spawned one starts and panics well before `main` ends, however busy the machine.
    const text = programRunning(
      'Int',
      ['spawn bad()', 'await time.delay(500ms)', '41 + (await runtime.delegate one())'].join('\n'),
      "from '/std/time' import * as time",
      'live async fn one() -> Int: 1',
      'ista async fn bad():',
      '  await time.delay(5ms)',
      '  panic("spawned boom")',
    );
    const run = await ista(project({ 'main.ista': text }), 'run', 'main.ista');
    expect(run.code).toBe(1);
    expect(run.err).toContain('spawned boom');
  });

  it('reports where a context waits when main calls it under an explicit key and nothing can wake it (§17.1)', async () => {
    const text = [
      runtimeImport,
      'ista async fn stuck() -> Int:',
      '  const s = Slot.create<Int>()',
      '  @Waypoint{"stuck-slot"}',
      '  const v = await s.take()',
      '  v',
      'live async fn main() -> Int: await runtime.run("o1") stuck()',
      '',
    ].join('\n');
    const run = await ista(project({ 'main.ista': text }), 'run', 'main.ista');
    expect(run.code).toBe(1);
    expect(run.err).toContain('stuck-slot');
  });

  it('is a usage error to run a file that does not exist', async () => {
    expect(await ista(project({}), 'run', 'nope.ista')).toEqual({
      code: 2,
      out: '',
      err: 'ista: no such file: nope.ista\n',
    });
  });
});
