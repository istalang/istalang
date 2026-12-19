/**
 * The HTTP ends over the leave app's build: what each answer's status is. The scenario over HTTP
 * (scenario/scenario.slow.test.ts) holds everything else to the in-process transcript.
 */

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { pageView } from '../../platform/app/slots.ts';
import { requestLeave, sara } from '../../scenario/leave.test-kit.ts';
import { inProcess, scenarioWorld } from '../../scenario/scenario.ts';
import { visitorOf } from '../../scenario/visitor.ts';
import { leaveBuild } from '../program/node.test-kit.ts';
import type { Build } from '../program/world.ts';
import { type Served, served } from './served.test-kit.ts';

let build: Build;
let http: Served | undefined;

beforeAll(async () => {
  build = await leaveBuild();
}, longTestTimeout);

afterEach(async () => {
  await http?.close();
  http = undefined;
});

/** The leave app's server, served over HTTP, push streams taken up `holdPushes` ms late. */
async function serving(holdPushes?: number): Promise<Served> {
  http = await served(inProcess(scenarioWorld(build)).server, holdPushes);
  return http;
}

const leavePage = pageView('leave', sara);
const viewPath = (person: string, view: string) =>
  `/people/${encodeURIComponent(person)}/views/${encodeURIComponent(view)}`;

describe('the HTTP API', () => {
  it('answers 404 for a person the directory lacks', async () => {
    const { base } = await serving();
    const statuses = await Promise.all([
      fetch(`${base}${viewPath('nobody', leavePage)}`),
      fetch(`${base}${viewPath('nobody', leavePage)}/pushes`),
    ]);
    expect(statuses.map(({ status }) => status)).toEqual([404, 404]);
  });

  it("answers a view not the person's to open with a 200 Refused", async () => {
    const { base } = await serving();
    const response = await fetch(`${base}${viewPath(sara, pageView('team', sara))}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ _type: 'Refused', why: 'Not yours to open' });
  });

  it('answers 400 to a post whose body is no JSON text', { timeout: longTestTimeout }, async () => {
    const { base } = await serving();
    await fetch(`${base}${viewPath(sara, leavePage)}`);
    const response = await fetch(`${base}${viewPath(sara, leavePage)}`, {
      method: 'POST',
      body: 'not json',
    });
    expect(response.status).toBe(400);
  });

  it('answers 409 to a listen before the person opened the view', async () => {
    const { base } = await serving();
    expect((await fetch(`${base}${viewPath(sara, leavePage)}/pushes`)).status).toBe(409);
  });

  it("draws a press's push to the view it was pressed in, however late its stream is taken up", {
    timeout: longTestTimeout,
  }, async () => {
    const setting = inProcess(scenarioWorld(build));
    const { world, server, platform } = setting;
    await requestLeave(setting);
    const [followed] = (await platform.me(sara)).inbox;
    http = await served(server, 200);
    const tab = visitorOf(world, http.transport, platform.people.memberOf(sara));
    const visit = await tab.open(followed?.view ?? '');
    expect(await tab.press(visit, 'Cancel the request')).toBe('ok');
    await tab.until(visit, (drawn) => drawn === '(closed)');
    expect(tab.text(visit)).toBe('(closed)');
    tab.close();
  });

  it("sends an opened view's document, then lets its person listen", {
    timeout: longTestTimeout,
  }, async () => {
    const { base } = await serving();
    const opened = await fetch(`${base}${viewPath(sara, leavePage)}`);
    expect(await opened.json()).toMatchObject({ _type: 'Opened', version: 1 });
    const stop = new AbortController();
    const pushes = await fetch(`${base}${viewPath(sara, leavePage)}/pushes`, {
      signal: stop.signal,
    });
    expect([pushes.status, pushes.headers.get('content-type')]).toEqual([200, 'text/event-stream']);
    stop.abort();
  });
});
