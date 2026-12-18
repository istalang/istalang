/**
 * A tab's view as a person types into it over a slow connection: every keystroke is a door call run
 * at once, drawn before any post comes back, and posts never hold door calls up: one is in flight at
 * a time, the next carrying every keystroke made meanwhile. The text never goes back, and the
 * server ends with all of it.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { pageView } from '../../platform/app/slots.ts';
import { type Node, nodesOf } from '../../platform/components/nodes.ts';
import { sara } from '../../scenario/leave.test-kit.ts';
import { inProcess, scenarioWorld } from '../../scenario/scenario.ts';
import { leaveBuild } from '../program/node.test-kit.ts';
import type { Build } from '../program/world.ts';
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

describe('typing into a view over a slow connection', { timeout: longTestTimeout }, () => {
  it('draws each keystroke at once, posts few, and never goes back', async () => {
    const { world, server } = inProcess(scenarioWorld(build));
    let posts = 0;
    let returned = 0;
    const slow: Transport = {
      ...server,
      post: async (person, view, posted) => {
        posts += 1;
        await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
        returned += 1;
        return server.post(person, view, posted);
      },
    };
    const opened = await createTab(world, slow, sara, (error) => {
      throw error;
    }).open(pageView('leave', sara));
    if (opened._type === 'Refused') {
      throw new Error(opened.why);
    }
    const [path] =
      [...nodesOf(opened.drawing())].find(([, node]) => node === reasonOf(opened.drawing())) ?? [];
    const [postsBefore, returnedBefore] = [posts, returned];
    const drawn: string[] = [];
    opened.subscribe(() => {
      const reason = reasonOf(opened.drawing());
      drawn.push(reason !== undefined && 'value' in reason ? String(reason.value) : '');
    });
    const typed = [...TYPED].map((_, i) =>
      opened.input({ _type: 'Event', node: path ?? '', value: TYPED.slice(0, i + 1) }),
    );
    await expect.poll(() => drawn.at(-1), { timeout: LATENCY_MS / 2, interval: 10 }).toBe(TYPED);
    expect(returned - returnedBefore).toBe(0);
    await Promise.all(typed);
    await opened.settled();
    expect(posts - postsBefore).toBeLessThan(TYPED.length);
    const typing = drawn.filter((value) => value !== '');
    expect(
      typing.every((value, i) => i === 0 || value.length >= (typing[i - 1]?.length ?? 0)),
    ).toBe(true);
    const fresh = await server.open(sara, pageView('leave', sara));
    expect(fresh._type === 'Opened' && reasonOf(fresh.document.drawing)).toMatchObject({
      value: TYPED,
    });
    opened.close();
  });
});
