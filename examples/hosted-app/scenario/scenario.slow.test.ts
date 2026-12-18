/**
 * The hosted app as a host runs it: its leave app built as the host builds it, then its scenario run
 * over the server and a tab per visit (scenario.ts), the tabs reaching the server in-process and
 * over HTTP alike. What each step shows, who may open what, what an input does, the calls posts
 * carried and how many posts it costs are held to the transcript below; byte counts, which follow
 * the compiler's and the runtime's encodings, are left out.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { served } from '../bridge/http/served.test-kit.ts';
import { leaveBuild } from '../bridge/program/node.test-kit.ts';
import { text } from '../bridge/sync/document.ts';
import { inProcess, type Setting, scenario, scenarioWorld } from './scenario.ts';

/** The byte counts a line shows, which follow the compiler's encodings, not the app. */
const figures = [/, up \d+ B, down \d+ B/gu];

/** Each line the scenario logs on `on`, its byte counts left out. */
async function transcript(on: Setting): Promise<readonly string[]> {
  const lines: string[] = [];
  await scenario(on, (...parts) => {
    lines.push(parts.map((part) => (typeof part === 'string' ? part : text(part))).join(' '));
  });
  return lines.map((line) => figures.reduce((shown, figure) => shown.replace(figure, ''), line));
}

/** The transcript with the tabs reaching the server over HTTP, served for the run alone. */
async function overHttp(): Promise<readonly string[]> {
  const setting = inProcess(scenarioWorld(await leaveBuild()));
  const http = await served(setting.server);
  try {
    return await transcript({ ...setting, transport: http.transport });
  } finally {
    await http.close();
  }
}

describe('a host running the hosted app', () => {
  it.each([
    ['in-process', async () => transcript(inProcess(scenarioWorld(await leaveBuild())))],
    ['over HTTP', overHttp],
  ])(
    'runs the leave scenario as its transcript says, %s',
    {
      timeout: longTestTimeout,
    },
    async (_, run) => {
      expect(await run()).toEqual([
        'page: # Leave | Days left: 26 | From="" (Required) | Days=1 | Reason="" | Show the leave rules=false | <Send> [posts 1]',
        'days=30: ok | rules: ok [posts 4]',
        '  now: # Leave | Days left: 26 | From="2026-12-20" | Days=30 (At most 26) | Reason="rest" | Hide the leave rules=true | Requests over 5 days go to HR as well. Unused days end on Nowruz. | <Send>',
        'reloaded: # Leave | Days left: 26 | From="2026-12-20" | Days=30 (At most 26) | Reason="rest" | Hide the leave rules=true | Requests over 5 days go to HR as well. Unused days end on Nowruz. | <Send> [posts 2]',
        'send at 30: An input shows an error',
        'send at 3: ok {start /pkg/ista/process.run → Running} [posts 2]',
        'followed: # Leave from 2026-12-20 | Days: 3 | From: 2026-12-20 | # Waiting for the approver | <Cancel the request>',
        'approval: # Sara: 3 days from 2026-12-20 | rest | Comment="" | <Approve> | <Reject>',
        'approval reloaded: # Sara: 3 days from 2026-12-20 | rest | Comment="enjoy" | <Approve> | <Reject>',
        "the case holds Sara's id: true | Ali's document holds it: false",
        'approve: ok {deliver → Returned}',
        'again: no Reject here (closed)',
        'followed now: (closed)',
        'rows: [{"data":{"left":23,"person":"person-sara-7f3"},"id":"row1"}]',
        'team: # Days left | Yearly days: 26 | Search="" | person-sara-7f3 | 23 | <Reset> {start /pkg/data/balances.findBalances → Returned [{"left":23,"person":"person-sara-7f3"}]} [posts 2]',
        'search "person": # Days left | Yearly days: 26 | Search="person" | person-sara-7f3 | 23 | <Reset> {start /pkg/data/balances.findBalances → Returned [{"left":23,"person":"person-sara-7f3"}]} [posts 2]',
        'search "x": # Days left | Yearly days: 26 | Search="x" {start /pkg/data/balances.findBalances → Returned []} [posts 2]',
        'search "person" again: # Days left | Yearly days: 26 | Search="person" | person-sara-7f3 | 23 | <Reset> {} [posts 1]',
        'reset (a button in a computed part): ok {start /pkg/ista/actions.reset → Returned}',
        'sara opens the team page: {"refused":"Not yours to open"}',
        'chat reloaded: # Request leave | Days left: 26 | From="2027-01-05" | Days=2 | Reason="trip" | <Send>',
        'send: ok {deliver → Returned}',
        'chat after: # Request leave | Sent: 2 days from 2027-01-05',
        'chat reloaded after: # Request leave | Sent: 2 days from 2027-01-05',
        'send again: no Send here',
        'total: {"posts":41}',
      ]);
    },
  );
});
