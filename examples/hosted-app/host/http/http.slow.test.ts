/**
 * The HTTP ends over the leave app's build: what each answer's status is, and that a copy's
 * snapshot crosses compressed. The scenario over HTTP (scenario/scenario.slow.test.ts) holds
 * everything else to the in-process transcript.
 */

import { ManualClock } from 'istalang/clock';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { scenarioWorld } from '../../scenario/scenario.ts';
import { visitorOf } from '../../scenario/visitor.ts';
import { leaveBuild } from '../server/build-folder.test-kit.ts';
import { pageView } from '../server/core.ts';
import { createServer } from '../server/index.ts';
import { leaveInstallation } from '../server/installation.ts';
import { ali, requestLeave, sara } from '../server/leave.test-kit.ts';
import type { Build } from '../world.ts';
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
  http = await served(createServer(scenarioWorld(build), leaveInstallation), holdPushes);
  return http;
}

const leavePage = pageView('leave', sara);
const viewPath = (person: string, view: string) =>
  `/people/${encodeURIComponent(person)}/views/${encodeURIComponent(view)}`;
const openBody = { method: 'POST', body: JSON.stringify({ open: true }) };
/** A press's line for a response its showing code took. */
const taken = /^responded .* → taken$/u;

describe('the HTTP API', () => {
  it('answers 404 for a person the directory lacks', async () => {
    const { base } = await serving();
    const statuses = await Promise.all([
      fetch(`${base}/people/nobody/me`),
      fetch(`${base}${viewPath('nobody', leavePage)}`, openBody),
      fetch(`${base}${viewPath('nobody', leavePage)}/pushes`),
    ]);
    expect(statuses.map(({ status }) => status)).toEqual([404, 404, 404]);
  });

  it("answers a view not the person's to open with a 200 Refused", async () => {
    const { base } = await serving();
    const response = await fetch(`${base}${viewPath(sara, pageView('team', sara))}`, openBody);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ _type: 'Refused', why: 'not yours to open' });
  });

  it('answers 409 to a listen before the person opened the view', async () => {
    const { base } = await serving();
    expect((await fetch(`${base}${viewPath(sara, leavePage)}/pushes`)).status).toBe(409);
  });

  it("draws a press's push to the view it was pressed in, however late its stream is taken up", {
    timeout: longTestTimeout,
  }, async () => {
    const world = scenarioWorld(build);
    const server = createServer(world, leaveInstallation);
    await requestLeave(world, server);
    const [followed] = (await server.me(sara)).inbox;
    http = await served(server, 200);
    const tab = visitorOf(world, http.transport, leaveInstallation.people.memberOf(sara));
    const visit = await tab.open(followed?.view ?? '');
    expect(await tab.press(visit, 'Cancel the request')).toMatch(taken);
    expect(tab.text(visit)).toContain('[Cancelled]');
    expect(visit.pushed()).toBeGreaterThan(0);
    tab.close();
  });

  it('sends an opened copy compressed as the request accepts, then lets its person listen', {
    timeout: longTestTimeout,
  }, async () => {
    const { base } = await serving();
    const opened = await fetch(`${base}${viewPath(sara, leavePage)}`, {
      ...openBody,
      headers: { 'accept-encoding': 'gzip' },
    });
    expect(opened.headers.get('content-encoding')).toBe('gzip');
    expect(await opened.json()).toMatchObject({ _type: 'Opened' });
    const stop = new AbortController();
    const pushes = await fetch(`${base}${viewPath(sara, leavePage)}/pushes`, {
      signal: stop.signal,
    });
    expect([pushes.status, pushes.headers.get('content-type')]).toEqual([200, 'text/event-stream']);
    stop.abort();
  });

  it("carries a person's reminder notices as the server lists them", {
    timeout: longTestTimeout,
  }, async () => {
    const clock = new ManualClock(BigInt(Date.parse('2026-12-18T10:00:00Z')));
    const world = { ...scenarioWorld(build), clock };
    const server = createServer(world, leaveInstallation);
    await requestLeave(world, server);
    clock.set(BigInt(Date.parse('2026-12-20T10:00:00Z')));
    await server.runDue();
    http = await served(server);
    const { notices } = await http.transport.me(ali);
    expect(notices).toEqual((await server.me(ali)).notices);
    expect(notices.map(({ at, kind }) => `${kind} ${at}`)).toEqual([
      'reminder 2026-12-20T10:00:00.000Z',
    ]);
    expect((await http.transport.me(sara)).notices).toEqual([]);
  });
});
