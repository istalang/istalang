/**
 * The manifest and the package root as `ista` users meet them (proposal 18, Manifest; §13.1
 * project sources): the package is found from any folder below its root, a manifest's problems stop
 * every command that compiles, a nested package is a package of its own for check, test, run and
 * build, and the lockfile is no module. Each test drives the CLI over real folders, so a later phase
 * that changes how roots, sources or manifests are found breaks one of these by name.
 */

import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { tempProject as project } from '../../project/project.test-kit.ts';
import { ista } from '../cli.test-kit.ts';

/** A manifest for the package `name`, with `extra` lines (already indented) after its fields. */
function manifest(name: string, ...extra: string[]): string {
  return [
    "from '/std/package' import Package, Program",
    'const package = Package:',
    `  name: "github.com/acme/${name}"`,
    '  version: "1.0.0"',
    '  ista: "*"',
    '  license: "MIT"',
    ...extra,
    '',
  ].join('\n');
}

/** A program printing its own package's name, read from its manifest as `/pkg/package`. */
const namesItsPackage = [
  "from '/pkg/package' import package",
  'live async fn main() -> String: package.name',
  '',
].join('\n');

const broken = 'fn broken() -> Int: "text"\n';

/** A package with a nested one in `sub/`, each holding its own errors. */
const nested = {
  'package.ista': manifest('outer'),
  'main.ista': namesItsPackage,
  'outer-broken.ista': broken,
  'sub/package.ista': manifest('inner'),
  'sub/main.ista': namesItsPackage,
  'sub/deep/inner-broken.ista': broken,
  'sub/deep/inner-broken.test.ista': broken,
};

describe('ista check', () => {
  it('finds the package from a folder below its root, naming files from where it runs', async () => {
    const root = project({
      'package.ista': manifest('outer'),
      'a/b/mod.ista': broken,
      'top.ista': broken,
    });
    const run = await ista(join(root, 'a'), 'check');
    expect(run.code).toBe(1);
    expect(run.out).toContain(`${join('b', 'mod.ista')}:1:21: error 5001`);
    expect(run.out).toContain(`${join('..', 'top.ista')}:1:21: error 5001`);
  });

  it("leaves out a nested package's folder, and checks the lockfile as a lockfile", async () => {
    const root = project({ ...nested, 'package-lock.ista': 'not even a module\n' });
    const run = await ista(root, 'check');
    expect(run.code).toBe(1);
    expect(run.out).toContain('outer-broken.ista:1:21: error 5001');
    expect(run.out).not.toContain('inner-broken');
    expect(run.out).toContain('package-lock.ista:1:1: error 6011');
  });

  it('checks a nested package as its own root when it runs inside it', async () => {
    const run = await ista(join(project(nested), 'sub'), 'check');
    expect(run.out).toContain(`${join('deep', 'inner-broken.ista')}:1:21: error 5001`);
    expect(run.out).toContain(`${join('deep', 'inner-broken.test.ista')}:1:21: error 5001`);
    expect(run.out).not.toContain('outer-broken');
  });

  it('reports a manifest problem on package.ista, whatever else is clean', async () => {
    const wrong = manifest('outer').replace('"1.0.0"', '"1.0"');
    const run = await ista(
      project({ 'package.ista': wrong, 'main.ista': namesItsPackage }),
      'check',
    );
    expect(run.code).toBe(1);
    expect(run.out).toContain("package.ista:4:12: error 6003: '1.0' is no semantic version");
  });

  it('refuses a manifest importing, or re-exporting from, anything but /std', async () => {
    const text = `from '/pkg/main' export *\n${manifest('outer')}`;
    const run = await ista(project({ 'package.ista': text, 'main.ista': '' }), 'check');
    expect(run.code).toBe(1);
    expect(run.out).toContain('package.ista:1:6: error 6010');
  });

  it('names the lockfile as no module when it is checked, or imported, by its path', async () => {
    const root = project({
      'package.ista': manifest('outer'),
      'package-lock.ista': '',
      'main.ista': "from '/pkg/package-lock' import * as lock\n",
    });
    const named = await ista(root, 'check', 'package-lock.ista');
    expect(named.code).toBe(2);
    expect(named.err).toContain('is the lockfile');
    const imported = await ista(root, 'check');
    expect(imported.code).toBe(1);
    expect(imported.out).toContain("error 3000: No module is named '/pkg/package-lock'.");
  });
});

describe('ista test', () => {
  it("takes a package's tests only, not those of a nested package", async () => {
    const root = project({
      'package.ista': manifest('outer'),
      'sub/package.ista': manifest('inner'),
      'sub/inner.test.ista': broken,
    });
    const run = await ista(root, 'test');
    expect(run.err).not.toContain('inner.test');
    expect(run.err).toBe('ista: no test found.\n');
  });
});

describe('a nested package', () => {
  it('runs its own program with its own manifest as /pkg/package, from either side', async () => {
    const root = project(nested);
    expect((await ista(root, 'run', 'sub/main')).out).toBe('"github.com/acme/inner"\n');
    expect((await ista(root, 'run')).out).toBe('"github.com/acme/outer"\n');
    expect((await ista(join(root, 'sub', 'deep'), 'run')).out).toBe('"github.com/acme/inner"\n');
    expect((await ista(join(root, 'sub', 'deep'), 'run', '../../main')).out).toBe(
      '"github.com/acme/outer"\n',
    );
  });
});

const outputs = mkdtempSync(join(tmpdir(), 'ista-packages-'));
afterAll(() => {
  rmSync(outputs, { recursive: true, force: true });
});

describe('ista build', () => {
  it('builds `main` with no program named, and refuses a manifest with problems', async () => {
    const out = join(outputs, 'main.mjs');
    const good = project({ 'package.ista': manifest('outer'), 'main.ista': namesItsPackage });
    expect(await ista(good, 'build', '--out', out)).toEqual({ code: 0, out: '', err: '' });
    expect(existsSync(out)).toBe(true);

    const wrongOut = join(outputs, 'wrong.mjs');
    const wrong = project({
      'package.ista': manifest('outer', '  programs:', '    "a/b": Program{main: "/pkg/main"}'),
      'main.ista': namesItsPackage,
    });
    const run = await ista(wrong, 'build', '--out', wrongOut);
    expect(run.code).toBe(1);
    expect(run.err).toContain('error 6006');
    expect(existsSync(wrongOut)).toBe(false);
  });
});
