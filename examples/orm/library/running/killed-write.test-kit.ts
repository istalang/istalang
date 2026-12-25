/**
 * A write from ista code in processes of its own, the first killed (`SIGKILL`) at a step of it, before the step happens or
 * after: whatever it asks of its database, and each commit of its workflow into its store. The next process, over the same
 * store and database, has to finish it.
 */

import { spawn } from 'node:child_process';
import { once as heard } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { definitionBytes } from '../../../../src/definition/definition.ts';
import { decodeJson } from '../../../../src/definition/formats/codec.ts';
import { whenFileDone } from '../../../../test/teardowns.ts';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { driverAt } from '../host/environment.ts';
import { gives, runtimeOver } from '../library.test-kit.ts';
import { ok, storedIn, usersProgram } from './users.test-kit.ts';
import type { WriterRequest } from './writer-process.test-kit.ts';

const program = usersProgram(`
# Begun once, so whichever process runs the program waits for the one write.
ista const _signingUp = db.first(insert(into: users, row: struct{email: "ada@x"}))
ista async fn _signedUp() -> Result<User?, DbError>: await _signingUp
live async fn signedUp() -> Result<User?, DbError>: await runtime.run("sign-up") _signedUp()
`);

/** What a process came to. */
interface Ended {
  readonly signal: NodeJS.Signals | null;
  /** What the program gave and the steps it took, of one that lived; what it said on its error stream. */
  readonly out: string;
  readonly err: string;
}

async function writer(request: WriterRequest): Promise<Ended> {
  const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
  const child = spawn(process.execPath, [
    '--import',
    here('../../../../scripts/ista-text-hook.ts'),
    here('writer-process.test-kit.ts'),
    JSON.stringify(request),
  ]);
  let out = '';
  let err = '';
  child.stdout.on('data', (text) => {
    out += String(text);
  });
  child.stderr.on('data', (text) => {
    err += String(text);
  });
  const [, signal] = (await heard(child, 'close')) as [number | null, NodeJS.Signals | null];
  return { signal, out, err };
}

/** How many of its cases run at once: each is two processes, one after the other. */
const atOnce = 6;

/** Declares the tests of a write whose process is killed; `newDatabase` gives the address of a new, empty database. */
export function testKilledWrites(name: string, newDatabase: () => string | Promise<string>): void {
  const directory = mkdtempSync(join(tmpdir(), 'orm-killed-'));
  whenFileDone(() => rmSync(directory, { recursive: true, force: true }));
  const definition = join(directory, 'program.bin');
  writeFileSync(definition, definitionBytes(program.definition));
  const start = program.definition.starts.find(({ key }) => key.includes('.signedUp('))?.key ?? '';
  let made = 0;

  /** What a new database with its tables, and a new store, are, for the processes given them. */
  const place = async (): Promise<WriterRequest> => {
    made += 1;
    const store = join(directory, `store-${made}`);
    const address = await newDatabase();
    const driver = driverAt(address);
    await gives(runtimeOver(driver), program, 'create');
    await driver.close();
    return { address, store, definition, start };
  };
  const stored = async ({ address }: WriterRequest) => {
    const driver = driverAt(address);
    const users = await storedIn(runtimeOver(driver), program);
    await driver.close();
    return users;
  };

  describe(`a write from ista code on ${name}, its process killed`, () => {
    it.each(['before', 'after'] as const)(
      '%s each step, is finished once by the next',
      async (when) => {
        const { steps } = saidBy(await writer(await place()));
        // The database's own, among the commits of the workflow into its store.
        expect(steps.filter((step) => step !== 'keep')).toEqual([
          'connect',
          'begin',
          'execute',
          'execute',
          'execute',
          'commit',
          'release',
        ]);
        expect(steps.at(-1)).toBe('keep');
        const cases = steps.map((step, at) => async () => {
          const request = await place();
          const killed = await writer({ ...request, dies: { at: at + 1, when } });
          const next = await writer(request);
          const users = await stored(request);
          return { step, signal: killed.signal, given: decodeJson(saidBy(next).outcome), users };
        });
        const ended = await inTurns(cases);
        for (const { step, signal, given, users } of ended) {
          expect({ step, signal, given, users }).toEqual({
            step,
            signal: 'SIGKILL',
            given: ok(users[0]),
            users: [{ id: expect.any(Number), email: 'ada@x' }],
          });
        }
      },
      longTestTimeout,
    );
  });
}

/** What a process that lived printed: what its program gave, as JSON, and the steps it took. */
function saidBy({ out, err }: Ended): {
  readonly outcome: string;
  readonly steps: readonly string[];
} {
  if (out === '') {
    throw new Error(`The process said nothing:\n${err}`);
  }
  return JSON.parse(out) as ReturnType<typeof saidBy>;
}

/** What each of `works` gives, `atOnce` of them running side by side. */
async function inTurns<Given>(works: readonly (() => Promise<Given>)[]): Promise<readonly Given[]> {
  if (works.length === 0) {
    return [];
  }
  const now = await Promise.all(works.slice(0, atOnce).map((work) => work()));
  return [...now, ...(await inTurns(works.slice(atOnce)))];
}
