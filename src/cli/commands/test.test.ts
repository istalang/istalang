/**
 * `ista test` end to end (§18): which modules it finds, what it prints, and its exit codes. What
 * the tests themselves can do is runtime/testing/'s to test; here they only pass, fail or skip.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { programRunning, runtimeImport } from '../../../test/main-runs.test-kit.ts';
import { specCode } from '../../../test/spec-examples.ts';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { diagnose } from '../../compiler/compile.ts';
import { tempProject as project } from '../../project/project.test-kit.ts';
import { ista, istaWith } from '../cli.test-kit.ts';
import { loadedSideRunner } from '../compile-entry.ts';
import { testProgramOf } from './test.ts';

/** A line reporting one test: its mark, then its title. */
const testLine = /^[✓✗-] /u;

/** A test module with one suite, `title`, of a passing, a failing and a skipped test. */
function suiteModule(title: string): string {
  return [
    "from '/std/testing' import Suite, Test, test, skip",
    'ista async fn passes():',
    '  ()',
    'ista async fn fails() -> Unit:',
    '  panic("on purpose")',
    `@Suite{"${title}"}`,
    'fn suite() -> Array<Test>: [',
    '  test("passes", passes),',
    '  test("fails", fails),',
    '  skip(test("skipped", fails)),',
    ']',
  ].join('\n');
}

/** A test module with one suite, `title`, of one passing test. */
function passingModule(title: string): string {
  return [
    "from '/std/testing' import Suite, Test, test",
    'ista async fn passes():',
    '  ()',
    `@Suite{"${title}"}`,
    'fn suite() -> Array<Test>: [test("passes", passes)]',
  ].join('\n');
}

describe('ista test', () => {
  it("runs every test module under the project, printing each test's mark and title, then a count", async () => {
    const root = project({
      'a.test.ista': suiteModule('a'),
      'nested/b.test.ista': passingModule('b'),
      'main.ista': programRunning(undefined, '()'),
    });
    const run = await ista(root, 'test');
    expect(run.code).toBe(1);
    expect(run.err).toBe('');
    const lines = run.out.split('\n');
    expect(lines.filter((line) => testLine.test(line))).toEqual([
      '✓ a › passes',
      '✗ a › fails',
      '- a › skipped',
      '✓ b › passes',
    ]);
    expect(lines[lines.indexOf('✗ a › fails') + 1]).toBe('    on purpose');
    expect(lines.at(-2)).toBe('2 passed, 1 failed, 1 skipped.');
  });

  it('checks its test modules whole, and of the rest only what they use (§17.3)', async () => {
    const files = {
      'lib.ista':
        'fn used<T>(x: T) -> Int: 1\nfn unused(x: Int) -> Int: "no"\nfn odd(x: Missing) -> Int: 1\nconst broken = nope()',
      'a.test.ista': `from './lib' import used\n${passingModule('a')}\nfn uses() -> Int: used("a")`,
    };
    const run = await ista(project(files), 'test');
    expect(run).toEqual({
      code: 0,
      out: '✓ a › passes\n1 passed, 0 failed, 0 skipped.\n',
      err: '',
    });
    const mistaken = `${files['a.test.ista']}\nfn helper<T>(x: T) -> Int: "no"`;
    const refused = await ista(project({ ...files, 'a.test.ista': mistaken }), 'test');
    expect(refused.code).toBe(1);
    expect(refused.out).toBe('');
    expect(refused.err).toContain('a.test.ista:');
    expect(refused.err).not.toContain('lib.ista:');
  });

  it('runs the test modules the given files and directories hold, and exits 0 when all pass', async () => {
    const root = project({
      'a.test.ista': suiteModule('a'),
      'dir/b.test.ista': passingModule('b'),
    });
    expect(await ista(root, 'test', 'dir')).toEqual({
      code: 0,
      out: '✓ b › passes\n1 passed, 0 failed, 0 skipped.\n',
      err: '',
    });
    expect((await ista(root, 'test', 'dir/b.test.ista')).code).toBe(0);
  });

  it('runs only the tests whose full title contains --filter', async () => {
    const root = project({ 'a.test.ista': suiteModule('a') });
    expect(await ista(root, 'test', '--filter', 'pass')).toEqual({
      code: 0,
      out: '✓ a › passes\n1 passed, 0 failed, 0 skipped.\n',
      err: '',
    });
  });

  it('marks a test failing as marked, with its reason, and counts it apart, exiting 0', async () => {
    const root = project({
      'a.test.ista': [
        "from '/std/testing' import Suite, Test, test, failing",
        'ista async fn fails() -> Unit:',
        '  panic("on purpose")',
        '@Suite{"a"}',
        'fn suite() -> Array<Test>: [failing("B1: it panics", test("fails", fails))]',
      ].join('\n'),
    });
    expect(await ista(root, 'test')).toEqual({
      code: 0,
      out: 'x a › fails\n    B1: it panics\n0 passed, 0 failed, 0 skipped, 1 failing as marked.\n',
      err: '',
    });
  });

  it('fails when no test is found, or when a module has errors, running nothing', async () => {
    expect(await ista(project({ 'main.ista': '' }), 'test')).toEqual({
      code: 1,
      out: '',
      err: 'ista: no test found.\n',
    });
    const broken = await ista(project({ 'a.test.ista': 'fn f() -> Int: "text"' }), 'test');
    expect(broken.code).toBe(1);
    expect(broken.out).toBe('');
    expect(broken.err).toContain('error 5001');
  });

  it("can't run with a path that isn't there, or a timeout that isn't milliseconds", async () => {
    const root = project({ 'a.test.ista': passingModule('a') });
    expect(await ista(root, 'test', 'gone')).toEqual({
      code: 2,
      out: '',
      err: 'ista: no such file: gone\n',
    });
    expect((await ista(root, 'test', '--timeout', 'soon')).code).toBe(2);
    expect((await ista(root, 'test', '--timeout', '0')).code).toBe(2);
  });

  it("follows a failure's message with the trace through the failing functions", async () => {
    const root = project({
      'a.test.ista': [
        "from '/std/testing' import Suite, Test, test",
        'fn inner() -> Unit: panic("trace me")',
        'ista async fn fails() -> Unit:',
        '  inner()',
        '@Suite{"s"}',
        'fn suite() -> Array<Test>: [test("t", fails)]',
      ].join('\n'),
    });
    const run = await ista(root, 'test');
    const lines = run.out.split('\n');
    expect(lines[0]).toBe('✗ s › t');
    expect(lines[1]).toBe('    trace me');
    expect(lines[2]?.startsWith('    at /pkg/a.test.inner ')).toBe(true);
    expect(lines[3]?.startsWith('    at /pkg/a.test.fails ')).toBe(true);
  });

  it("traces a panic of `!` from where the `!` stands, never through the prelude's `_unwrap`", async () => {
    const root = project({
      'a.test.ista': [
        "from '/std/testing' import Suite, Test, test",
        'fn fromResult() -> Int: (Err("bad") as Result<Int, String>)!',
        'fn fromOptional() -> Int: (none as Int?)!',
        'ista async fn failsOnErr() -> Unit:',
        '  _ = fromResult()',
        'ista async fn failsOnNone() -> Unit:',
        '  _ = fromOptional()',
        '@Suite{"s"}',
        'fn suite() -> Array<Test>: [test("err", failsOnErr), test("none", failsOnNone)]',
      ].join('\n'),
    });
    const lines = (await ista(root, 'test')).out.split('\n');
    expect(lines.filter((line) => line.includes('_unwrap'))).toEqual([]);
    const at = (message: string) => {
      const from = lines.indexOf(`    ${message}`);
      return lines
        .slice(from + 1, from + 3)
        .map((line) => line.trim().split(' ').slice(0, 2).join(' '));
    };
    expect(at('bad')).toEqual(['at /pkg/a.test.fromResult', 'at /pkg/a.test.failsOnErr']);
    expect(at('Force-unwrapped none.')).toEqual([
      'at /pkg/a.test.fromOptional',
      'at /pkg/a.test.failsOnNone',
    ]);
  });

  it('follows a failure with the log records its instances committed, one JSON line each', async () => {
    const root = project({
      'a.test.ista': [
        "from '/std/testing' import Suite, Test, test",
        "from '/std/log' import * as log",
        runtimeImport,
        'ista async fn fails() -> Unit:',
        '  log.info("kept", struct{n: 1})',
        '  await runtime.commit()',
        '  log.info("lost")',
        '  panic("stop")',
        '@Suite{"s"}',
        'fn suite() -> Array<Test>: [test("t", fails)]',
      ].join('\n'),
    });
    const run = await ista(root, 'test');
    const logs = run.out.split('\n').filter((line) => line.startsWith('    {'));
    expect(logs.map((line) => JSON.parse(line) as unknown)).toEqual([
      expect.objectContaining({
        instance: 'test',
        level: 'info',
        message: 'kept',
        fields: { n: 1 },
      }),
    ]);
  });

  it('refuses a non-test module that imports a test module, running nothing', async () => {
    const root = project({
      'a.test.ista': passingModule('a'),
      'prod.ista': "from './a.test' import Suite\nfn y() -> Int: 1",
    });
    const run = await ista(root, 'check');
    expect(run.code).toBe(1);
    expect(run.err + run.out).toContain('error 4015');
  });

  it("runs spec §18's suite against spec §20.1's purchase approval", {
    timeout: longTestTimeout,
  }, async () => {
    const suite = new URL('../../../test/spec-suites/purchase.test.ista', import.meta.url);
    const root = project({
      'purchase.ista': [...specCode('20.1 Purchase approval'), ''].join('\n'),
      'purchase.test.ista': readFileSync(suite, 'utf8'),
    });
    const run = await ista(root, 'test');
    expect(run.err).toBe('');
    expect(
      run.out.split('\n').filter((line) => testLine.test(line) && !line.startsWith('✓ ')),
    ).toEqual([]);
    expect(run.code).toBe(0);
  });

  it("starts from a snapshot's checks, never from what another fuel computed", async () => {
    const source = [
      passingModule('a'),
      'fn counted(n: Int) -> Int:',
      '  let sum = 0',
      '  for i in 0..n:',
      '    sum += i',
      '  sum',
      'const big = counted(20_000)',
      'fn uses() -> Int: big',
    ].join('\n');
    const root = project({ 'a.test.ista': source });
    const { program } = testProgramOf(root, [], await loadedSideRunner());
    diagnose(program);
    const fromSnapshot = (...args: readonly string[]) =>
      istaWith({ localRepositories: true, snapshot: program }, root, 'test', ...args);
    expect((await fromSnapshot()).code).toBe(0);
    const cold = await ista(root, 'test', '--constant-fuel', '50');
    expect(cold.err).toContain('error 5972');
    expect(await fromSnapshot('--constant-fuel', '50')).toEqual(cold);
  });
});
