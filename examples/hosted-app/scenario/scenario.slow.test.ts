/**
 * The hosted app as a host runs it: its leave app built as the host builds it, then its scenario run
 * over the server and a tab per visit (scenario.ts), the tabs reaching the server in-process and
 * over HTTP alike. What each step shows, who may open what, what a press does, and how many posts
 * it costs are held to the transcript below; byte counts, which follow the compiler's encodings and
 * HTTP's compression, are left out.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { jsonText } from '../appkit/renderer/json.ts';
import { served } from '../host/http/served.test-kit.ts';
import { leaveBuild } from '../host/server/build-folder.test-kit.ts';
import { inProcess, type Setting, scenario, scenarioWorld } from './scenario.ts';

/** The byte counts a line shows, which follow the compiler's encodings, not the app. */
const figures = [
  /, up \d+ B, down \d+ B/gu,
  /, \d+ bytes/gu,
  /,"bytes":\d+/gu,
  /"up":\d+,"down":\d+,/gu,
];

/** Each line the scenario logs on `on`, its byte counts left out. */
async function transcript(on: Setting): Promise<readonly string[]> {
  const lines: string[] = [];
  await scenario(on, (...parts) => {
    lines.push(parts.map((part) => (typeof part === 'string' ? part : jsonText(part))).join(' '));
  });
  return lines.map((line) => figures.reduce((text, figure) => text.replace(figure, ''), line));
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
    },
  );
});
