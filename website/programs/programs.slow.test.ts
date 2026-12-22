/**
 * Every program the site shows is right: each package here checks, is in canonical format and passes
 * its own tests, run as users run them, and each host a page shows does what the page says of it.
 */

import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { globSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it, onTestFinished } from 'vitest';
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

  it('passes its tests', { timeout: longTestTimeout }, async () => {
    const { stdout } = await inPackage('test');
    expect(stdout).toContain(', 0 failed, 0 skipped.');
  });
});

/** A run of the package `name` on its own host and a store of its own, as its page has a reader start it. */
function hosted(name: string, env: readonly (readonly [string, string])[] = []) {
  const store = mkdtempSync(join(tmpdir(), 'istalang-program-'));
  const child = spawn(process.execPath, [ista, 'run', '--store', store, '--host', 'host.mjs'], {
    cwd: join(programs, name),
    env: Object.fromEntries(env),
  });
  onTestFinished(() => {
    child.kill();
    rmSync(store, { recursive: true, force: true });
  });
  return child;
}

/** What `output` has written once `wanted` is in it; the run ending without it fails the test. */
async function written(output: AsyncIterable<unknown>, wanted: string): Promise<string> {
  let text = '';
  for await (const chunk of output) {
    text += String(chunk);
    if (text.includes(wanted)) {
      return text;
    }
  }
  throw new Error(`The run ended without '${wanted}': ${text}`);
}

it('the landing’s host answers what its program asks', { timeout: longTestTimeout }, async () => {
  // Stopped once it has answered: a run stays until its deadline's timer fires (debts.md).
  await expect(written(hosted('landing').stdout, '\n')).resolves.toBe('"paid: rcpt_PR-0193"\n');
});

it('the agent’s host asks its reader, searches and ends', {
  timeout: longTestTimeout,
}, async () => {
  const program = hosted('agent');
  const outcome = written(program.stdout, '\n');
  await written(program.stderr.pipe(new PassThrough()), 'Draft 1');
  program.stdin.write('Margins?\n');
  await written(program.stderr.pipe(new PassThrough()), 'Draft 2');
  program.stdin.write('\n');
  await expect(outcome).resolves.toContain('Found on \\"Margins?\\"');
});

it('the expense’s host shows each person their screen', { timeout: longTestTimeout }, async () => {
  const port = await freePort();
  const program = hosted('expense', [['PORT', String(port)]]);
  const outcome = written(program.stdout, '\n');
  await written(program.stderr, 'ista: run');
  const of = (person: string) => `http://localhost:${port}/${person}`;
  const screen = async (person: string, wanted: string) => {
    const { body } = await fetch(`${of(person)}/screen`);
    if (body === null) {
      throw new Error('The host streams no screen.');
    }
    return written(body.pipeThrough(new TextDecoderStream()), wanted);
  };
  const tell = (person: string, event: object) =>
    fetch(`${of(person)}/events`, { method: 'POST', body: JSON.stringify(event) });

  await screen('sam', '#0');
  await tell('sam', { _type: 'Typed', key: '#0', value: 'Train' });
  await tell('sam', { _type: 'Typed', key: '#1', value: '900' });
  await screen('sam', 'Dana has to approve it.');
  await tell('sam', { _type: 'Pressed', label: 'Send' });
  await screen('sam', 'Waiting for dana.');
  await screen('dana', 'Train: 900 euros');
  await tell('dana', { _type: 'Pressed', label: 'Approve' });
  await screen('sam', 'Your expense: approved.');
  await expect(outcome).resolves.toBe('"approved"\n');
});

/** A port nothing listens on. */
async function freePort(): Promise<number> {
  const server = createServer().listen(0);
  await once(server, 'listening');
  const address = server.address();
  server.close();
  if (address === null || typeof address === 'string') {
    throw new Error('A server on a port has an address.');
  }
  return address.port;
}
