/**
 * The server over the leave app's build, as tabs reach it: a document moves only from the version a
 * post was made from, so a person's second tab that missed a change adopts the server's document and
 * its dropped press runs nothing; and what a view's calls may do is decided for the person who
 * posted them, whatever the view's state says.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { pageView } from '../../platform/app/slots.ts';
import { ali, requestLeave, sara } from '../../scenario/leave.test-kit.ts';
import { inProcess, scenarioWorld } from '../../scenario/scenario.ts';
import { visitorOf } from '../../scenario/visitor.ts';
import type { Call, Outcome } from '../contract.ts';
import { createTab } from '../mirror/index.ts';
import { leaveBuild } from '../program/node.test-kit.ts';
import type { Build } from '../program/world.ts';
import type { Transport } from '../wire.ts';

let build: Build;
beforeAll(async () => {
  build = await leaveBuild();
}, longTestTimeout);

const home = pageView('leave', sara);

describe('a document two tabs of one person post to', { timeout: longTestTimeout }, () => {
  it('refuses the stale tab with the document, which it adopts, its press running nothing', async () => {
    const { world, server, platform } = inProcess(scenarioWorld(build));
    const member = platform.people.memberOf(sara);
    // The second tab hears no push, so it misses what the first posts.
    const deaf: Transport = { ...server, listen: () => () => undefined };
    const first = visitorOf(world, server, member);
    const second = visitorOf(world, deaf, member);
    const missed = await second.open(home);
    await second.edit(missed, 'From', '2026-12-20');
    await second.edit(missed, 'Days', 3);
    const moved = await first.open(home);
    await first.edit(moved, 'Reason', 'rest');
    expect(await second.press(missed, 'Send')).toBe('The view changed elsewhere first');
    expect(second.text(missed)).toBe(first.text(moved));
    // Nothing but the page itself is placed: the dropped press started no case.
    expect([...server.state.placed.keys()]).toEqual([home]);
  });
});

describe('the calls a post carries', { timeout: longTestTimeout }, () => {
  it('runs only what the posting person may, whatever the view asks', async () => {
    const setting = inProcess(scenarioWorld(build));
    const { server, platform } = setting;
    await requestLeave(setting);
    const [approval] = (await platform.me(ali)).inbox;
    const opened = await server.open(sara, home);
    if (opened._type !== 'Opened') {
      throw new Error(opened.why);
    }
    const slot = (name: string) => build.app.actions[name]?.run ?? '';
    const calls: Call[] = [
      { _type: 'Start', id: 'hr-only', run: slot('resetDaysLeft'), arg: sara },
      { _type: 'Start', id: 'no-slot', run: '/pkg/data/balances.changeLeft', arg: null },
      { _type: 'Deliver', id: 'a-page', view: home, value: null },
      { _type: 'Deliver', id: 'not-hers', view: approval?.view ?? '', value: null },
    ];
    const reply = await server.post(sara, home, { base: opened.version, patch: [], calls });
    expect(reply).toMatchObject({
      _type: 'Accepted',
      results: [
        { id: 'hr-only', outcome: { _type: 'Refused', why: 'Not yours to start' } },
        { id: 'no-slot', outcome: { _type: 'Refused', why: 'No slot of the app starts it' } },
        { id: 'a-page', outcome: { _type: 'Refused' } },
        { id: 'not-hers', outcome: { _type: 'Refused' } },
      ],
    });
    expect(platform.rows).toEqual([]);
  });
});

describe("a call's outcome", { timeout: longTestTimeout }, () => {
  it('tells the person a refusal or a failure, as the view refusing their input', async () => {
    const { world, server, platform } = inProcess(scenarioWorld(build));
    const opened = await createTab(world, server, sara, (error) => {
      throw error;
    }).open(home);
    if (opened._type === 'Refused') {
      throw new Error(opened.why);
    }
    const answer = (outcome: Outcome) => opened.input({ _type: 'Answer', id: 'call#9', outcome });
    expect(await answer({ _type: 'Refused', why: 'Not yours to start' })).toBe(
      'Not yours to start',
    );
    expect(await answer({ _type: 'Panicked' })).toBe('It failed');
    expect(await answer({ _type: 'Running' })).toBeNull();
    expect(platform.rows).toEqual([]);
  });
});
