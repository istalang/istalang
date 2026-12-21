/**
 * `ista build` writes one JavaScript module that a host imports and starts, its runtime library
 * reached as `istalang/live` through the package's own exports, so the module runs as a host
 * installing the package runs it, its ista code and the host's store included, kept in memory; a
 * program with errors writes nothing. `--start` keeps only the starts it names, a build keeps the
 * functions `runtime.keyOf` keys and a whole build its constants' instances, and `--release` builds
 * what runs alike with empty traces.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { execPath } from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { distRoot } from '../../../test/built-modules.test-kit.ts';
import { liveMain, runtimeImport } from '../../../test/main-runs.test-kit.ts';
import { tempProject as project } from '../../project/project.test-kit.ts';
import { ista } from '../cli.test-kit.ts';
import { framework, openKey, renderKey } from '../starts.test-kit.ts';

/** How a built module begins: importing the runtime library by its package's name. */
const importsLibrary = /^import \{ program \} from "istalang\/live";/u;
const panicked = /^panic: /u;
const reportsError = /error/u;
/** A caller's key as a program reads it: 16 lowercase hex digits. */
const sixteenHex = /^[0-9a-f]{16}$/u;
/** An outcome whose second item is a trace starting in `main`, at the `Error` literal. */
const tracedInMain = /^\["8","at \/pkg\/main\.main \(\/pkg\/main:1:59\)/u;

// Inside the package, so its module imports `istalang/live` as an installed package's would.
const outputs = mkdtempSync(fileURLToPath(new URL('build-', distRoot())));
afterAll(() => {
  rmSync(outputs, { recursive: true, force: true });
});

let built = 0;

/** Where a test's module is written. */
function output(): string {
  built += 1;
  return join(outputs, `program-${built}.mjs`);
}

/** What `script` prints, given the program the module at `path` default-exports as `program`. */
function printed(path: string, script: string): string {
  const imported = `const { default: program } = await import(${JSON.stringify(pathToFileURL(path).href)});\n`;
  const run = spawnSync(execPath, ['--input-type=module', '--eval', imported + script], {
    encoding: 'utf8',
  });
  return run.stdout.trim() || run.stderr;
}

/** What the module at `path` gives when a host starts its `main` with `start`, as JSON text. */
function started(path: string, start = '{}'): string {
  return printed(
    path,
    `const ended = await program.start(${start});
console.log(ended.kind === 'finished' ? ended.encoded.text : 'panic: ' + ended.message);`,
  );
}

describe('ista build', () => {
  it('writes a module whose main a host starts, importing the runtime library by name', async () => {
    const root = project({
      'main.ista':
        'live async fn main() -> String: await twice(fn(n: Int) -> Int: n + 1)\nlive async fn twice(f: fn(Int) -> Int) -> String: String(f(f(1)))\n',
    });
    const out = output();
    expect(await ista(root, 'build', 'main.ista', '--out', out)).toEqual({
      code: 0,
      out: '',
      err: '',
    });
    expect(readFileSync(out, 'utf8')).toMatch(importsLibrary);
    expect(started(out)).toBe('"3"');
  });

  it("gives the host's externs to the program and its panics back", async () => {
    const root = project({
      'main.ista':
        'extern live async fn ask() -> Int\nlive async fn main() -> Int: div(100, await ask())\n',
    });
    const out = output();
    expect((await ista(root, 'build', 'main.ista', '--out', out)).code).toBe(0);
    expect(started(out, "{ externs: { '/pkg/main.ask()': () => Promise.resolve(25n) } }")).toBe(
      '4',
    );
    expect(started(out, "{ externs: { '/pkg/main.ask()': () => Promise.resolve(0n) } }")).toMatch(
      panicked,
    );
  });

  it('runs the ista code a context of the program runs, kept in memory', async () => {
    const root = project({
      'main.ista': `${runtimeImport}\n${liveMain('Int', { call: 'work()' })}\nista async fn work() -> Int: 1\n`,
    });
    const out = output();
    expect((await ista(root, 'build', 'main.ista', '--out', out)).code).toBe(0);
    expect(started(out)).toBe('1');
  });

  it("opens the host's store, kept in memory", async () => {
    const root = project({
      'main.ista': `${runtimeImport}\nfrom '/std/runtime' import Runtime\nlive async fn main() -> Int:\n  const rt = await Runtime.open(runtime.hostStore())\n  2\n`,
    });
    const out = output();
    expect((await ista(root, 'build', 'main.ista', '--out', out)).code).toBe(0);
    expect(started(out)).toBe('2');
  });

  it('keeps only the starts --start names, by key or by name', async () => {
    const root = project({
      'main.ista': [
        'fn add(a: Int, b: Int) -> Int: a + b',
        'fn add(a: Float, b: Float) -> Float: a + b',
        'fn other() -> Int: 0',
        'live async fn main() -> Int: add(1, 2)',
        '',
      ].join('\n'),
    });
    const out = output();
    const run = await ista(
      root,
      ...['build', 'main.ista', '--out', out, '--start', 'add', '--start', '/pkg/main.other()'],
    );
    expect(run.code).toBe(0);
    expect(printed(out, 'console.log(JSON.stringify(program.starts));')).toBe(
      JSON.stringify([
        '/pkg/main.add(Float, Float)',
        '/pkg/main.add(Int, Int)',
        '/pkg/main.other()',
      ]),
    );
    expect(started(out, "{ function: '/pkg/main.add(Int, Int)', arguments: [2n, 3n] }")).toBe('5');
  });

  it("keeps a framework's page a constant names and the view its code keys, as a whole build does", async () => {
    const root = project({ 'main.ista': framework });
    const drawn = JSON.stringify({ props: { name: 'Sara' }, render: renderKey });
    const wiring = output();
    const interfaceFile = join(root, 'interface.json');
    const args = ['build', 'main.ista', '--interface', interfaceFile, '--const', 'home'];
    expect((await ista(root, ...args, '--out', wiring)).code).toBe(0);
    expect(started(wiring, `{ function: '${openKey}', arguments: ['Sara'] }`)).toBe(drawn);
    const whole = output();
    expect((await ista(root, 'build', 'main.ista', '--out', whole)).code).toBe(0);
    expect(started(whole)).toBe(drawn);
    expect(started(whole, `{ function: '${openKey}', arguments: ['Sara'] }`)).toBe(drawn);
  });

  it('builds the starts it names of a program with no main, and only those (§17.1)', async () => {
    const root = project({
      'main.ista': [
        'fn add(a: Int, b: Int) -> Int: a + b',
        'live async fn count(n: Int) -> Int: n',
        'fn _hidden<T>(t: T) -> T: t',
        '',
      ].join('\n'),
    });
    const out = output();
    const run = await ista(
      root,
      ...['build', 'main.ista', '--out', out, '--start', 'add', '--start', 'count'],
    );
    expect(run).toEqual({ code: 0, out: '', err: '' });
    expect(printed(out, 'console.log(JSON.stringify(program.starts));')).toBe(
      JSON.stringify(['/pkg/main.add(Int, Int)', '/pkg/main.count(Int)']),
    );
    expect(started(out, "{ function: '/pkg/main.add(Int, Int)', arguments: [2n, 3n] }")).toBe('5');
  });

  it('builds a whole program with no main, a host starting it by key, and refuses a start it names that is none', async () => {
    const root = project({ 'main.ista': 'fn add(a: Int, b: Int) -> Int: a + b\n' });
    const out = output();
    expect(await ista(root, 'build', 'main.ista', '--out', out)).toEqual({
      code: 0,
      out: '',
      err: '',
    });
    expect(started(out, "{ function: '/pkg/main.add(Int, Int)', arguments: [2n, 3n] }")).toBe('5');
    const unnamed = await ista(root, 'build', 'main.ista', '--out', output(), '--start', 'nope');
    expect(unnamed.code).toBe(1);
    expect(unnamed.err).toContain("named 'nope'");
  });

  it('writes nothing for a --start naming no function a host may start', async () => {
    const root = project({
      'main.ista': 'live async fn main() -> Int: 1\nfn _generic<T>(t: T) -> T: t\n',
    });
    const out = output();
    const run = await ista(
      root,
      ...['build', 'main.ista', '--out', out, '--start', 'main', '--start', '_generic'],
    );
    expect(run).toMatchObject({ code: 1, out: '' });
    expect(run.err).toContain("named '_generic'");
    expect(run.err).not.toContain("'main'");
    expect(existsSync(out)).toBe(false);
  });

  it('builds for release what runs as the debug build does, its traces empty', async () => {
    const root = project({
      'main.ista': [
        'live async fn main() -> Array<String>: [String(twice(4)), Error{message: "m", code: "c"}.trace]',
        'fn twice(n: Int) -> Int: n * 2',
        '',
      ].join('\n'),
    });
    const [debug, release] = [output(), output()];
    expect((await ista(root, 'build', 'main.ista', '--out', debug)).code).toBe(0);
    expect((await ista(root, 'build', 'main.ista', '--out', release, '--release')).code).toBe(0);
    expect(started(debug)).toMatch(tracedInMain);
    expect(started(release)).toBe('["8",""]');
    expect(readFileSync(release, 'utf8').length).toBeLessThan(readFileSync(debug, 'utf8').length);
  });

  it('builds for release the caller keys a debug build passes, their 16 hex digits alike (§6.1)', async () => {
    const root = project({
      'main.ista': [
        'fn who() -> String: __caller?.toString() ?? "none"',
        'fn caller() -> String: who()',
        'live async fn main() -> Array<String>: [caller(), (fn(): who())()]',
        '',
      ].join('\n'),
    });
    const [debug, release] = [output(), output()];
    expect((await ista(root, 'build', 'main.ista', '--out', debug)).code).toBe(0);
    expect((await ista(root, 'build', 'main.ista', '--out', release, '--release')).code).toBe(0);
    const [fromFunction, fromLambda] = JSON.parse(started(debug)) as string[];
    expect(fromFunction).toMatch(sixteenHex);
    expect(fromLambda).toMatch(sixteenHex);
    expect(fromFunction).not.toBe(fromLambda);
    expect(started(release)).toBe(started(debug));
  });

  it('builds for release a panic and a failing extern alike, their traces empty (§12)', async () => {
    const root = project({
      'main.ista': [
        'extern live async fn ask() -> Int',
        'live async fn main() -> Int: div(100, await ask())',
        '',
      ].join('\n'),
    });
    const [debug, release] = [output(), output()];
    expect((await ista(root, 'build', 'main.ista', '--out', debug)).code).toBe(0);
    expect((await ista(root, 'build', 'main.ista', '--out', release, '--release')).code).toBe(0);
    const zero = "{ externs: { '/pkg/main.ask()': () => Promise.resolve(0n) } }";
    const trace = (path: string) =>
      printed(
        path,
        `const ended = await program.start(${zero});\nconsole.log(JSON.stringify([ended.kind, ended.failure.message, ended.failure.trace]));`,
      );
    const [kind, message, tracedDebug] = JSON.parse(trace(debug)) as [string, string, string];
    const [kindRelease, messageRelease, tracedRelease] = JSON.parse(trace(release)) as [
      string,
      string,
      string,
    ];
    expect(tracedDebug).toContain('/pkg/main.main');
    expect([kindRelease, tracedRelease]).toEqual([kind, '']);
    expect(messageRelease).toBe(message);
  });

  it('writes nothing for a program with errors, reporting them', async () => {
    const root = project({ 'main.ista': 'live async fn main() -> Int: "no"\n' });
    const out = output();
    const run = await ista(root, 'build', 'main.ista', '--out', out);
    expect(run).toMatchObject({ code: 1, out: '' });
    expect(run.err).toMatch(reportsError);
    expect(existsSync(out)).toBe(false);
  });
});
