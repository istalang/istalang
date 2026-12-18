/**
 * The hosted app (examples/hosted-app) as a host runs it: its leave app built as the host builds it
 * (the whole program, and its wiring naming `app` and `doors`), then its scenario run over one
 * server and a browser per person, each a runtime over its own store deploying that build
 * (examples/hosted-app/scenario.mjs). What each step shows, who may open what, what a press does,
 * and how many posts it costs are held to the transcript below; byte counts, which follow the
 * compiler's encodings, are left out.
 */

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { ista } from '../src/cli/cli.test-kit.ts';
import { builtProgram } from '../src/live/built-program.test-kit.ts';
import { createRuntime } from '../src/runtime/host/index.ts';
import { memoryStore } from '../src/runtime/store.ts';
import { stdNatives } from '../src/stdlib/natives.ts';
import { longTestTimeout } from './timeouts.ts';

const example = new URL('../examples/hosted-app/', import.meta.url);
const leave = fileURLToPath(new URL('leave/', example));
const folder = mkdtempSync(join(tmpdir(), 'hosted-app-'));

/** The scenario module's one export, as the test calls it. */
interface ScenarioModule {
  readonly scenario: (host: {
    readonly createRuntime: typeof createRuntime;
    readonly memoryStore: typeof memoryStore;
    readonly stdNatives: typeof stdNatives;
    readonly live: unknown;
    readonly whole: unknown;
    readonly wiring: unknown;
    readonly log: (...parts: readonly unknown[]) => void;
  }) => Promise<void>;
}

/** The interface body `ista build` wrote to `file`. */
const bodyOf = (file: string) =>
  (JSON.parse(readFileSync(file, 'utf8')) as { readonly body: Record<string, unknown> }).body;

/** The leave app built into the test's folder, as `name`, with `args` after the entry. */
async function build(name: string, ...args: readonly string[]) {
  const run = await ista(
    leave,
    'build',
    'app.ista',
    '--out',
    join(folder, `${name}.mjs`),
    '--interface',
    join(folder, `${name}.json`),
    ...args,
  );
  if (run.code !== 0) {
    throw new Error(`ista build failed: ${run.err}`);
  }
  return bodyOf(join(folder, `${name}.json`));
}

const big = (_key: string, value: unknown) => (typeof value === 'bigint' ? Number(value) : value);
/** The byte counts a line shows, which follow the compiler's encodings, not the app. */
const figures = [
  /, up \d+ B, down \d+ B/gu,
  /, \d+ bytes/gu,
  /,"bytes":\d+/gu,
  /"up":\d+,"down":\d+,/gu,
];

/** Each line the scenario logs, its byte counts left out. */
async function transcript(): Promise<readonly string[]> {
  const whole = await build('whole');
  const wiring = (await build('wiring', '--const', 'app', '--const', 'doors')).constants;
  const live = await builtProgram(readFileSync(join(folder, 'whole.mjs'), 'utf8'));
  const { scenario } = (await import(new URL('scenario.mjs', example).href)) as ScenarioModule;
  const lines: string[] = [];
  await scenario({
    createRuntime,
    memoryStore,
    stdNatives,
    live,
    whole,
    wiring,
    log: (...parts) => {
      lines.push(
        parts
          .map((part) => (typeof part === 'string' ? part : JSON.stringify(part, big)))
          .join(' '),
      );
    },
  });
  return lines.map((line) => figures.reduce((text, figure) => text.replace(figure, ''), line));
}

afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

describe('a host running the hosted app', () => {
  it('runs the leave scenario as its transcript says', { timeout: longTestTimeout }, async () => {
    expect(await transcript()).toEqual([
      'page: # Leave | Days left: 26 | From="" (Required) | Days=1 | Reason="" | Show the leave rules=false | <Send> [posts 1]',
      'days=30: {"patches":1} | rules: {"patches":3} [posts 0]',
      '  now: # Leave | Days left: 26 | From="2026-12-20" | Days=30 (At most 26) | Reason="rest" | Hide the leave rules=true | Requests over 5 days go to HR as well. Unused days end on Nowruz. | <Send>',
      'settled: synced 3 edit(s) [posts 1]',
      'reloaded: # Leave | Days left: 26 | From="2026-12-20" | Days=30 (At most 26) | Reason="rest" | Show the leave rules=false | <Send> [posts 1]',
      'send at 30: refused: An input shows an error',
      'send at 3: called /pkg/ista/process.run {"days":3,"from":"2026-12-20","reason":"rest"} → running [posts 1]',
      'followed: # Leave from 2026-12-20 | Days: 3 | From: 2026-12-20 | # Waiting for the approver | <Cancel the request>',
      'approval: # Sara: 3 days from 2026-12-20 | rest | Comment="" | <Approve> | <Reject>',
      'comment settled: synced 1 edit(s) [posts 1]',
      'approval reloaded: # Sara: 3 days from 2026-12-20 | rest | Comment="enjoy" | <Approve> | <Reject>',
      "the case holds Sara's id: true | Ali's copy holds it: false",
      'approve: responded {"_type":"Decided","decision":{"_type":"Approve"},"comment":"enjoy"} → taken',
      'again: the view is closed',
      'followed now: # Leave from 2026-12-20 | Days: 3 | From: 2026-12-20 | [Approved] | enjoy (pushed: 7 patches)',
      'rows: [{"id":"row1","data":{"left":23,"person":"person-sara-7f3"}}]',
      'team: # Days left | Yearly days: 26 | Search="" | person-sara-7f3 | 23 | <Reset> [posts 1]',
      'search "person": {"patches":6,"fetched":1} # Days left | Yearly days: 26 | Search="person" | person-sara-7f3 | 23 | <Reset> [posts 1]',
      'search "x": {"patches":6,"fetched":1} # Days left | Yearly days: 26 | Search="x" [posts 1]',
      'search "person" again: {"patches":5} [posts 0]',
      'reset (a button in a computed part): called /pkg/ista/actions.reset "person-sara-7f3" → returned',
      'sara opens the team page: {"refused":"not yours to open"}',
      'chat settled: synced 3 edit(s)',
      'chat reloaded: # Request leave | Days left: 26 | From="2027-01-05" | Days=2 | Reason="trip" | <Send>',
      'send: responded {"days":2,"from":"2027-01-05","reason":"trip"} → taken',
      'chat after: # Request leave | Sent: 2 days from 2027-01-05',
      'send again: refused: No button is there',
      'total: {"posts":22}',
    ]);
  });
});
