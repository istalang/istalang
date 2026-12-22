/**
 * The tea timer as its page runs it, on a stand-in for the document: it counts after a click, and
 * lets go of the page's listener with the wait it was for.
 */

import { execFile } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it, onTestFinished, vi } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';

const timer = import.meta.dirname;
const ista = fileURLToPath(new URL('../../../dist/cli/main.js', import.meta.url));

it('counts down after a click, until it is stopped', { timeout: longTestTimeout }, async () => {
  mkdirSync(join(timer, 'builds'), { recursive: true });
  await promisify(execFile)(
    process.execPath,
    [ista, 'build', 'timer.ista', '--out', 'builds/timer.mjs', '--release'],
    { cwd: timer },
  );
  const output = { textContent: '' };
  const buttons = new Map(['#start', '#stop'].map((id) => [id, new EventTarget()]));
  vi.stubGlobal('document', { querySelector: (id: string) => buttons.get(id) ?? output });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const press = (id: string) => buttons.get(id)?.dispatchEvent(new Event('click'));

  // The page runs until it is closed, so its module never finishes loading.
  import(join(timer, 'page.mjs')).catch(() => undefined);
  await vi.waitFor(() => expect(output.textContent).toBe('Ready.'), longTestTimeout);
  press('#stop');
  press('#start');
  await vi.waitFor(() => expect(output.textContent).toBe('180 seconds left'));
  await vi.waitFor(() => expect(output.textContent).toBe('179 seconds left'), 5000);
  press('#stop');
  await vi.waitFor(() => expect(output.textContent).toBe('Ready.'));
});
