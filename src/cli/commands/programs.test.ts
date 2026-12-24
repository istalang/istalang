/**
 * The programs of a package (proposal 18, Programs), as `ista run` and `ista build` take them:
 * by name from the manifest, `main` by default (`/pkg/main` unless the manifest names it), or by a
 * file's path, `.ista` implied; from anywhere under the package's root. A program's module reads
 * the package's own manifest as `/pkg/package`.
 */

import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { tempProject as project } from '../../project/project.test-kit.ts';
import { ista } from '../cli.test-kit.ts';

/** A manifest naming the programs `programs`, by name and entry module. */
function manifest(programs: Readonly<Record<string, string>> = {}): string {
  const lines = Object.entries(programs).map(
    ([name, entry]) => `    "${name}": Program{main: "${entry}"}`,
  );
  return [
    "from '/std/package' import Package, Program",
    'const package = Package:',
    '  name: "github.com/acme/tools"',
    '  version: "1.2.3"',
    '  ista: "*"',
    '  license: "MIT"',
    ...(lines.length === 0 ? [] : ['  programs:', ...lines]),
    '',
  ].join('\n');
}

/** A module whose `main` gives `value`. */
function returning(value: string): string {
  return `live async fn main() -> String: ${value}\n`;
}

const tools = {
  'package.ista': manifest({ reindex: '/pkg/tools/reindex', main: '/pkg/app' }),
  'app.ista': returning('"app"'),
  'main.ista': returning('"main"'),
  'tools/reindex.ista': `from '/pkg/package' import package\n${returning('`reindex ${package.version}`')}`,
};

describe('ista run', () => {
  it('runs a program the manifest names, which reads the manifest as /pkg/package', async () => {
    expect(await ista(project(tools), 'run', 'reindex')).toEqual({
      code: 0,
      out: '"reindex 1.2.3"\n',
      err: '',
    });
  });

  it("runs the manifest's main with no program named, and /pkg/main when it names none", async () => {
    expect((await ista(project(tools), 'run')).out).toBe('"app"\n');
    const plain = project({ 'package.ista': manifest(), 'main.ista': returning('"main"') });
    expect((await ista(plain, 'run')).out).toBe('"main"\n');
    expect((await ista(project({ 'main.ista': returning('"bare"') }), 'run')).out).toBe('"bare"\n');
  });

  it("takes an argument with a '/' or ending in .ista as a file's path, .ista implied", async () => {
    const root = project(tools);
    expect((await ista(root, 'run', 'tools/reindex')).out).toBe('"reindex 1.2.3"\n');
    expect((await ista(root, 'run', 'main.ista')).out).toBe('"main"\n');
  });

  it("finds the package's manifest from a folder below its root", async () => {
    const root = project(tools);
    expect((await ista(join(root, 'tools'), 'run', 'reindex')).out).toBe('"reindex 1.2.3"\n');
    expect((await ista(join(root, 'tools'), 'run', './reindex')).out).toBe('"reindex 1.2.3"\n');
  });

  it('refuses a program the manifest does not name, listing the ones it does', async () => {
    const run = await ista(project(tools), 'run', 'seed');
    expect(run).toEqual({
      code: 2,
      out: '',
      err: "ista: no program is named 'seed'; the package's are reindex, main.\n",
    });
  });

  it('reports a program whose entry names no module as a problem of the manifest', async () => {
    const root = project({ ...tools, 'package.ista': manifest({ gone: '/pkg/tools/gone' }) });
    const run = await ista(root, 'run', 'gone');
    expect(run.code).toBe(1);
    expect(run.err).toContain('error 6020');
    expect((await ista(root, 'check')).out).toContain('error 6020');
  });

  it('reports a manifest with problems, running nothing', async () => {
    const root = project({ ...tools, 'package.ista': manifest().replace('1.2.3', 'one') });
    const run = await ista(root, 'run', 'reindex');
    expect(run.code).toBe(1);
    expect(run.err).toContain('error 6003');
  });
});

/** A program giving back its arguments. */
const echo = {
  'package.ista': manifest({ echo: '/pkg/echo', reindex: '/pkg/tools/reindex' }),
  'tools/reindex.ista': returning('"done"'),
  'echo.ista': 'live async fn main(args: Array<String>) -> Array<String>: args\n',
  'main.ista': 'live async fn main(args: Array<String>) -> String: "main " + args.join(" ")\n',
};

describe("a program's arguments", () => {
  it.each([
    ['as they are written', ['--', 'a', '--b=c', '', 'd e'], ['a', '--b=c', '', 'd e']],
    ["even those that are ista's", ['--', '--store', '--', '-h'], ['--store', '--', '-h']],
    ['none where none are given', [], []],
    ['none after a bare --', ['--'], []],
  ])('reach main %s', async (_case, given, args) => {
    expect(await ista(project(echo), 'run', 'echo', ...given)).toEqual({
      code: 0,
      out: `${JSON.stringify(args)}\n`,
      err: '',
    });
  });

  it('reach the program main where none is named', async () => {
    expect((await ista(project(echo), 'run', '--', 'echo', 'b')).out).toBe('"main echo b"\n');
  });

  it('given to a main that takes none are an error', async () => {
    expect(await ista(project(echo), 'run', 'reindex', '--', 'a', '--b=c')).toEqual({
      code: 1,
      out: '',
      err: "ista: tools/reindex.ista's 'main' takes no arguments: declare 'main(args: Array<String>)' to read a --b=c.\n",
    });
  });

  it('are refused before the --', async () => {
    const run = await ista(project(echo), 'run', 'echo', 'a', '--', 'b');
    expect(run).toMatchObject({ code: 2, out: '' });
    expect(run.err).toContain("write the program's after '--'");
  });
});

const outputs = mkdtempSync(join(tmpdir(), 'ista-programs-'));
afterAll(() => {
  rmSync(outputs, { recursive: true, force: true });
});

describe('ista build', () => {
  it('builds a program the manifest names', async () => {
    const out = join(outputs, 'reindex.mjs');
    expect(await ista(project(tools), 'build', 'reindex', '--out', out)).toEqual({
      code: 0,
      out: '',
      err: '',
    });
    expect(existsSync(out)).toBe(true);
  });
});
