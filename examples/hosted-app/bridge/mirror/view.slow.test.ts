/**
 * A tab's view as a person types into it over a slow connection: every keystroke is a door call run
 * at once, drawn before any post comes back, and posts never hold door calls up: one is in flight at
 * a time, the next carrying every keystroke made meanwhile. The text never goes back, and the
 * server ends with all of it. A second tab's post landing while the first's is in flight still
 * reaches the first.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { pageView } from '../../platform/app/slots.ts';
import { type Node, nodesOf } from '../../platform/components/nodes.ts';
import { sara } from '../../scenario/leave.test-kit.ts';
import { inProcess, scenarioWorld } from '../../scenario/scenario.ts';
import { leaveBuild } from '../program/node.test-kit.ts';
import type { Build, World } from '../program/world.ts';
import type { Transport } from '../wire.ts';
import { createTab } from './index.ts';

/** How long each post takes to come back: far longer than typing the text. */
const LATENCY_MS = 1000;
const TYPED = 'hello world';

let build: Build;
beforeAll(async () => {
  build = await leaveBuild();
}, longTestTimeout);

const reasonOf = (drawing: unknown): Node | undefined =>
  [...nodesOf(drawing).values()].find((node) => 'label' in node && node.label === 'Reason');

const reasonValue = (drawing: unknown): string => {
  const reason = reasonOf(drawing);
  return reason !== undefined && 'value' in reason ? String(reason.value) : '';
};

const leavePage = pageView('leave', sara);

/** Sara's leave page open in a tab of `world` over `transport`, and its Reason field typed into. */
async function saraTab(
  world: World,
  transport: Transport,
  onFailed: (error: unknown) => void = (error) => {
    throw error;
  },
) {
  const opened = await createTab(world, transport, sara, onFailed).open(leavePage);
  if (opened._type === 'Refused') {
    throw new Error(opened.why);
  }
  const [path = ''] =
    [...nodesOf(opened.drawing())].find(([, node]) => node === reasonOf(opened.drawing())) ?? [];
  const type = (value: string) => opened.input({ _type: 'Event', node: path, value });
  return { opened, type };
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('typing into a view over a slow connection', { timeout: longTestTimeout }, () => {
  it('draws each keystroke at once, posts few, and never goes back', async () => {
    const { world, server } = inProcess(scenarioWorld(build));
    let posts = 0;
    let returned = 0;
    const slow: Transport = {
      ...server,
      post: async (person, view, posted) => {
        posts += 1;
        await delay(LATENCY_MS);
        returned += 1;
        return server.post(person, view, posted);
      },
    };
    const { opened, type } = await saraTab(world, slow);
    const [postsBefore, returnedBefore] = [posts, returned];
    const drawn: string[] = [];
    opened.subscribe(() => drawn.push(reasonValue(opened.drawing())));
    const typed = [...TYPED].map((_, i) => type(TYPED.slice(0, i + 1)));
    await expect.poll(() => drawn.at(-1), { timeout: LATENCY_MS / 2, interval: 10 }).toBe(TYPED);
    expect(returned - returnedBefore).toBe(0);
    await Promise.all(typed);
    await opened.settled();
    expect(posts - postsBefore).toBeLessThan(TYPED.length);
    const typing = drawn.filter((value) => value !== '');
    expect(
      typing.every((value, i) => i === 0 || value.length >= (typing[i - 1]?.length ?? 0)),
    ).toBe(true);
    const fresh = await server.open(sara, leavePage);
    expect(fresh._type === 'Opened' && reasonOf(fresh.document.drawing)).toMatchObject({
      value: TYPED,
    });
    opened.close();
  });
});

describe("a person's two tabs, one of them slow", { timeout: longTestTimeout }, () => {
  it("catches up with the other tab's post that landed while its own was in flight", async () => {
    const { world, server } = inProcess(scenarioWorld(build));
    let committed = false;
    const slowReplies: Transport = {
      ...server,
      post: async (person, view, posted) => {
        const reply = await server.post(person, view, posted);
        committed = true;
        await delay(LATENCY_MS);
        return reply;
      },
    };
    const slow = await saraTab(world, slowReplies);
    const quick = await saraTab(world, server);
    await Promise.all([slow.opened.settled(), quick.opened.settled()]);
    committed = false;
    const typedSlow = slow.type('from the slow tab');
    await expect.poll(() => committed, { interval: 10 }).toBe(true);
    await expect
      .poll(() => reasonValue(quick.opened.drawing()), { interval: 10 })
      .toBe('from the slow tab');
    expect(await quick.type('from the quick tab')).toBeNull();
    expect(await typedSlow).toBeNull();
    await slow.opened.settled();
    expect(reasonValue(slow.opened.drawing())).toBe('from the quick tab');
    slow.opened.close();
    quick.opened.close();
  });
});

describe('a view opened twice in one tab', { timeout: longTestTimeout }, () => {
  it('is one view, opened once, which listens until the last of its openers closes it', async () => {
    const { world, server } = inProcess(scenarioWorld(build));
    let opens = 0;
    const counted: Transport = {
      ...server,
      open: (person, view) => {
        opens += 1;
        return server.open(person, view);
      },
    };
    const tab = createTab(world, counted, sara, (error) => {
      throw error;
    });
    const [first, second] = await Promise.all([tab.open(leavePage), tab.open(leavePage)]);
    if (first._type === 'Refused' || second._type === 'Refused') {
      throw new Error('The leave page was refused.');
    }
    expect(opens).toBe(1);
    first.close();
    const other = await saraTab(world, server);
    expect(await other.type('from another tab')).toBeNull();
    await second.settled();
    expect(reasonValue(second.drawing())).toBe('from another tab');
    second.close();
    other.opened.close();
  });
});

describe('a post that fails', { timeout: longTestTimeout }, () => {
  it('tells its caller, and the view posts again on the next input, its calls not sent twice', async () => {
    const { world, server } = inProcess(scenarioWorld(build));
    /** The posts to drop: one, once armed. */
    const dropping = new Set<'next'>();
    const flaky: Transport = {
      ...server,
      post: (person, view, posted) => {
        if (dropping.delete('next')) {
          return Promise.reject(new Error('The network dropped it.'));
        }
        return server.post(person, view, posted);
      },
    };
    const failures: unknown[] = [];
    const { opened, type } = await saraTab(world, flaky, (error) => failures.push(error));
    dropping.add('next');
    expect(await type('lost')).toBe("The change didn't reach the server");
    await expect.poll(() => failures.length).toBe(1);
    expect(await type('kept')).toBeNull();
    await opened.settled();
    const fresh = await server.open(sara, leavePage);
    expect(fresh._type === 'Opened' && reasonValue(fresh.document.drawing)).toBe('kept');
    opened.close();
  });
});
