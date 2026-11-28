/**
 * `ista init` makes a directory a package (proposal 18): it writes a manifest that checks clean,
 * named by the Git remote when there is one, and never overwrites one already there.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tempProject as project } from '../../project/project.test-kit.ts';
import { ista } from '../cli.test-kit.ts';

const named = /name: "(?<name>[^"]+)"/u;
const placeholder = /^example\.com\/your-name\//u;

/** The name the manifest at `root` gives its package. */
function nameIn(root: string): string | undefined {
  return named.exec(readFileSync(join(root, 'package.ista'), 'utf8'))?.groups?.name;
}

describe('ista init', () => {
  it('writes a manifest that `ista check` finds clean', async () => {
    const root = project({ 'main.ista': 'live async fn main() -> Int: 1\n' });
    expect(await ista(root, 'init')).toEqual({ code: 0, out: 'Wrote package.ista.\n', err: '' });
    expect(await ista(root, 'check')).toEqual({ code: 0, out: '', err: '' });
    expect(nameIn(root)).toMatch(placeholder);
  });

  it('names the package by the Git remote origin', async () => {
    const root = project({});
    execFileSync('git', ['init', '--quiet'], { cwd: root });
    execFileSync('git', ['remote', 'add', 'origin', 'git@github.com:acme/billing.git'], {
      cwd: root,
    });
    await ista(root, 'init');
    expect(nameIn(root)).toBe('github.com/acme/billing');
  });

  it('warns, writing it all the same, that a folder inside a package leaves that package', async () => {
    const root = project({
      'package.ista': "import Package from '/std/package'\n",
      'tools/a.ista': '',
    });
    const run = await ista(join(root, 'tools'), 'init');
    expect(run.code).toBe(0);
    expect(run.err).toBe(
      `ista: warning: this folder lay in the package at ${root}; it is a package of its own now, so that package leaves it out.\n`,
    );
    expect(nameIn(join(root, 'tools'))).toMatch(placeholder);
  });

  it('leaves a manifest already there alone', async () => {
    const root = project({ 'package.ista': 'kept\n' });
    expect((await ista(root, 'init')).code).toBe(2);
    expect(readFileSync(join(root, 'package.ista'), 'utf8')).toBe('kept\n');
  });
});
