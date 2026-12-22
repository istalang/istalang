/**
 * Every program the site shows is right: each package here checks, is in canonical format and passes
 * the tests it has, run as users run them, and the landing's host answers what its program asks.
 */

import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { globSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../test/timeouts.ts';

const programs = import.meta.dirname;
const ista = fileURLToPath(new URL('../../dist/cli/main.js', import.meta.url));
const run = promisify(execFile);
const packages = globSync('*/package.ista', { cwd: programs }).map((manifest) => dirname(manifest));

describe.each(packages)('%s', (name) => {
  const inPackage = (...words: string[]) =>
    run(process.execPath, [ista, ...words], { cwd: join(programs, name) });

  it('checks, formatted', { timeout: longTestTimeout }, async () => {
    await expect(inPackage('check')).resolves.toMatchObject({ stdout: '' });
    await expect(inPackage('fmt', '--check')).resolves.toMatchObject({ stdout: '' });
  });

  const tested = globSync('**/*.test.ista', { cwd: join(programs, name) }).length > 0;
  it('passes the tests it has', { timeout: longTestTimeout, skip: !tested }, async () => {
    const { stdout } = await inPackage('test');
    expect(stdout).toContain(', 0 failed, 0 skipped.');
  });
});

it('the landing’s host answers what its program asks', { timeout: longTestTimeout }, async () => {
  const child = spawn(process.execPath, [ista, 'run', 'main.ista', '--host', 'host.mjs'], {
    cwd: join(programs, 'landing'),
  });
  // Stopped once it has answered: a run stays until its deadline's timer fires (debts.md).
  const [output] = await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => ['It gave no outcome.']),
  ]);
  child.kill();
  expect(String(output)).toBe('"paid: rcpt_PR-0193"\n');
});
