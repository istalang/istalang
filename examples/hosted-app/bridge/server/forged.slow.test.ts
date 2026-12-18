/**
 * What a hostile tab can post: a view's state is untrusted, so a post is whatever bytes its person
 * chose. A post that is not one (a patch that isn't a patch, calls that aren't calls) or that was
 * made on a version already taken does nothing, and leaves the server serving everyone, the person's
 * document as it was.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { pageView } from '../../platform/app/slots.ts';
import { leaveInstallation } from '../../platform/installation.ts';
import { counting } from '../../scenario/counting.ts';
import { requestLeave, sara } from '../../scenario/leave.test-kit.ts';
import { inProcess, scenarioWorld } from '../../scenario/scenario.ts';
import { visitorOf } from '../../scenario/visitor.ts';
import type { Call } from '../contract.ts';
import { leaveBuild } from '../program/node.test-kit.ts';
import type { Build } from '../program/world.ts';
import type { Posted } from '../wire.ts';
import { NotOpened } from './index.ts';
import { emptyState, serverExterns } from './running.ts';

let build: Build;
beforeAll(async () => {
  build = await leaveBuild();
}, longTestTimeout);

const home = pageView('leave', sara);

/** The server with Sara's home page open, and a post of hers, forged as `forge` says. */
async function forging() {
  const setting = inProcess(scenarioWorld(build));
  const { server, platform } = setting;
  const opened = await server.open(sara, home);
  if (opened._type !== 'Opened') {
    throw new Error(opened.why);
  }
  const post = (forged: unknown) => server.post(sara, home, forged as Posted);
  return { setting, server, platform, opened, post };
}

describe('a forged post', { timeout: longTestTimeout }, () => {
  it.each([
    ['a patch that is no list', { base: 1, patch: 'x', calls: [] }],
    ['a patch of operations that are no operations', { base: 1, patch: [1, null], calls: [] }],
    ['an operation of no kind', { base: 1, patch: [{ op: 'frob', path: '/document' }], calls: [] }],
    ['a patch past the document', { base: 1, patch: [{ op: 'remove', path: '/nope' }], calls: [] }],
    ['no patch', { base: 1, calls: [] }],
    ['no calls', { base: 1, patch: [] }],
    ['calls that are no list', { base: 1, patch: [], calls: 'x' }],
    ['a call of no kind', { base: 1, patch: [], calls: [{ _type: 'Frob', id: 'x' }] }],
    ['a call that is null', { base: 1, patch: [], calls: [null] }],
  ])('with %s leaves the document and the server as they were', async (_, forged) => {
    const { server, opened, post, setting } = await forging();
    // Whether it is refused by an answer or a throw is the transport's; what it leaves is not.
    await post(forged).catch(() => undefined);
    const after = await server.open(sara, home);
    expect(after).toEqual(opened);
    expect(setting.platform.rows).toEqual([]);
  });

  it('on a version already taken runs none of its calls, however often it is sent', async () => {
    const { server, platform, opened, post } = await forging();
    const slot = Object.values(build.app.actions).find(({ run }) => run.endsWith('.reset'));
    const calls: Call[] = [{ _type: 'Start', id: 'c1', run: slot?.run ?? '', arg: null }];
    const first = await post({ base: opened.version, patch: [], calls });
    expect(first).toMatchObject({ _type: 'Accepted' });
    const contexts = () => [...server.state.placed.keys()].length;
    const before = contexts();
    for (let again = 0; again < 3; again += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: each replay is one after the other.
      const replay = await post({ base: opened.version, patch: [], calls });
      expect(replay).toMatchObject({ _type: 'Stale', version: opened.version + 1 });
    }
    expect(contexts()).toBe(before);
    expect(platform.rows).toEqual([]);
  });

  it("can't make another person's document move, nor one the person never opened", async () => {
    const setting = inProcess(scenarioWorld(build));
    await requestLeave(setting);
    const { server, platform } = setting;
    const [approval] = (await platform.me('a1')).inbox;
    await expect(
      server.post(sara, approval?.view ?? '', { base: 1, patch: [], calls: [] }),
    ).rejects.toBeInstanceOf(NotOpened);
  });
});

describe('a deliver a view asks for', { timeout: longTestTimeout }, () => {
  it("is refused when it names a view's instance rather than a view the server shows", async () => {
    const { opened, post } = await forging();
    const calls: Call[] = [
      { _type: 'Deliver', id: 'instance', view: opened.instance, value: null },
      { _type: 'Deliver', id: 'nowhere', view: 'no-such-view', value: null },
    ];
    expect(await post({ base: opened.version, patch: [], calls })).toMatchObject({
      _type: 'Accepted',
      results: [
        { id: 'instance', outcome: { _type: 'Refused' } },
        { id: 'nowhere', outcome: { _type: 'Refused' } },
      ],
    });
  });
});

describe("a person's two tabs", { timeout: longTestTimeout }, () => {
  it('post once for an edit, which the other tab draws with no post of its own', async () => {
    const { setting, server } = await forging();
    const { world, platform } = setting;
    const member = platform.people.memberOf(sara);
    const mine = counting(server);
    const theirs = counting(server);
    const first = visitorOf(world, mine.transport, member);
    const second = visitorOf(world, theirs.transport, member);
    const here = await first.open(home);
    const there = await second.open(home);
    const [mineBefore, theirsBefore] = [mine.traffic.posts, theirs.traffic.posts];
    expect(await first.edit(here, 'Reason', 'rest')).toBe('ok');
    await second.until(there, (drawn) => drawn.includes('Reason="rest"'));
    expect([mine.traffic.posts - mineBefore, theirs.traffic.posts - theirsBefore]).toEqual([1, 0]);
    expect(second.text(there)).toBe(first.text(here));
    first.close();
    second.close();
  });
});

describe("the externs a build's contexts reach", { timeout: longTestTimeout }, () => {
  it("are the contract's and the installation's data alone: any other extern refuses", () => {
    const { world, platform } = inProcess(scenarioWorld(build));
    const externs = serverExterns(world, emptyState(), platform.seam);
    const unbound = (key: string) => {
      try {
        externs[key]?.();
      } catch (error) {
        return String(error).includes("isn't bound");
      }
      return false;
    };
    const given = (key: string) =>
      key.startsWith('/lib/contract/') || key in leaveInstallation.data;
    const refusing = build.externs.filter(unbound);
    expect(build.externs.filter((key) => !given(key))).toEqual(refusing);
  });
});
