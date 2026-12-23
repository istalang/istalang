/**
 * Every program the site shows is right: each package here checks, is in canonical format and passes
 * the tests it has, run as users run them. What a page says of running one, stopping it and running
 * it again is so.
 */

import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, globSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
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

/** A folder a program saves in, gone after the test. */
function newStore(): string {
  const store = mkdtempSync(join(tmpdir(), 'istalang-program-'));
  onTestFinished(() => rmSync(store, { recursive: true, force: true }));
  return store;
}

/** A run of the package `name` saving in `store`, started as its page has a reader start it. */
function started(name: string, store: string, { port }: { readonly port?: number } = {}) {
  const host = existsSync(join(programs, name, 'host.mjs')) ? ['--host', 'host.mjs'] : [];
  const child = spawn(process.execPath, [ista, 'run', '--store', store, ...host], {
    cwd: join(programs, name),
    env: port === undefined ? {} : Object.fromEntries([['PORT', String(port)]]),
  });
  onTestFinished(() => {
    child.kill();
  });
  const outcome = written(child.stdout, '\n');
  // A run that is stopped gives none.
  outcome.catch(() => undefined);
  let heard = '';
  child.stderr.on('data', (chunk) => {
    heard += String(chunk);
  });
  return {
    /** What it prints once it ends. */
    outcome,
    /** What it has said to the terminal from its start, once that includes `wanted`. */
    said: (wanted: string) => holding(() => heard, wanted),
    answer: (line: string) => child.stdin.write(`${line}\n`),
    /** Stops it where it stands, as Ctrl+C does. */
    stop: async () => {
      child.kill('SIGINT');
      await once(child, 'exit');
    },
  };
}

/** Once the instance `name` is saved in `store` with `text`: what it said before that may run again. */
const saved = (store: string, name: string, text: string) =>
  holding(() => readFileSync(join(store, 'instances', `${name}.json`), 'utf8'), text);

/** What `read` gives, once it holds `wanted`. */
const holding = (read: () => string, wanted: string): Promise<string> =>
  vi.waitFor(() => {
    const text = read();
    if (!text.includes(wanted)) {
      throw new Error(`Without '${wanted}': ${text}`);
    }
    return text;
  }, longTestTimeout);

/** What `output` has written once `wanted` is in it; its ending without it fails the test. */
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

it('the quickstart’s countdown carries on where it was stopped', {
  timeout: longTestTimeout,
}, async () => {
  const store = newStore();
  const first = started('greeting', store);
  await first.said('step 2');
  await first.stop();
  const second = started('greeting', store);
  await expect(second.said('step 4')).resolves.not.toContain('step 2');
  await expect(second.outcome).resolves.toBe('"finished after 4 steps"\n');
});

it('the landing’s host answers what its program asks', { timeout: longTestTimeout }, async () => {
  // Stopped once it has answered: a run stays until its deadline's timer fires (debts.md).
  await expect(started('landing', newStore()).outcome).resolves.toBe('"paid: rcpt_PR-0193"\n');
});

it('the agent, stopped at its second draft, asks only its reader again', {
  timeout: longTestTimeout,
}, async () => {
  const store = newStore();
  const first = started('agent', store);
  await first.said('Draft 1');
  first.answer('Margins?');
  await first.said('Draft 2');
  await saved(store, 'acme', '(Found on');
  await first.stop();
  const second = started('agent', store);
  await second.said('ista: run');
  second.answer('');
  await expect(second.outcome).resolves.toContain('Found on \\"Margins?\\"');
  await expect(second.said('')).resolves.not.toContain('[model]');
});

it('the expense, stopped at each step, shows both their screens again', {
  timeout: longTestTimeout,
}, async () => {
  const store = newStore();
  const port = await freePort();
  const { screen, tell } = pagesAt(port);
  const restarted = async () => {
    const program = started('expense', store, { port });
    await program.said('ista: run');
    return program;
  };
  const first = await restarted();
  await screen('sam', '#0');
  await tell('sam', { _type: 'Typed', key: '#0', value: 'Train' });
  await screen('sam', 'Train');
  await saved(store, 'claim', 'Train');
  await first.stop();

  const second = await restarted();
  await screen('sam', 'Train');
  await tell('sam', { _type: 'Typed', key: '#1', value: '900' });
  await screen('sam', 'Dana has to approve it.');
  await tell('sam', { _type: 'Pressed', label: 'Send' });
  await screen('dana', 'Train: 900 euros');
  await saved(store, 'claim', 'Waiting for dana.');
  await second.stop();

  const third = await restarted();
  await screen('sam', 'Waiting for dana.');
  await screen('dana', 'Train: 900 euros');
  await tell('dana', { _type: 'Pressed', label: 'Approve' });
  await screen('sam', 'Your expense: approved.');
  await expect(third.outcome).resolves.toBe('"approved"\n');
});

/** The expense's pages as a browser uses them: a person's screen, and what they do on it. */
function pagesAt(port: number) {
  const of = (person: string) => `http://localhost:${port}/${person}`;
  return {
    screen: async (person: string, wanted: string) => {
      const { body } = await fetch(`${of(person)}/screen`);
      if (body === null) {
        throw new Error('The host streams no screen.');
      }
      return written(body.pipeThrough(new TextDecoderStream()), wanted);
    },
    tell: (person: string, event: object) =>
      fetch(`${of(person)}/events`, { method: 'POST', body: JSON.stringify(event) }),
  };
}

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
