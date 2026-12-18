/**
 * What `me` lists for each person of the leave app's installation, over its build: the pages their
 * roles admit, the Inbox views reaching them (a `Member` view its member's only, an `AnyOf` view the
 * role's), To do apart from Following, and the chat of the calls they started. Views given `TurnsIn`
 * a role go to its members in turn, counted per audience across placements; who is admitted or
 * reached is the app's rules', which appkit's own suite holds to every audience
 * (appkit/rules.test.ista).
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { scenarioWorld } from '../../scenario/scenario.ts';
import { visitorOf } from '../../scenario/visitor.ts';
import { actionRun, type Build, externKey } from '../world.ts';
import { leaveBuild } from './build-folder.test-kit.ts';
import { settlePlaced } from './copies.ts';
import { createCore, createServer, NotOpened } from './index.ts';
import { directoryOf, leaveInstallation, UnknownPerson } from './installation.ts';
import { me } from './me.ts';

let build: Build;

beforeAll(async () => {
  build = await leaveBuild();
}, longTestTimeout);

const sara = 'person-sara-7f3';
const ali = 'a1';
const hana = 'h1';

/** A server over the leave build where Sara has asked for leave in the chat. */
async function requested() {
  const world = scenarioWorld(build);
  const server = createServer(world, leaveInstallation);
  await server.call(sara, actionRun(build, 'requestLeave'), {});
  const tab = visitorOf(world, server, leaveInstallation.people.memberOf(sara));
  const [form] = (await server.me(sara)).chat;
  const visit = await tab.open(form?.view ?? '');
  await tab.edit(visit, 'From', '2027-01-05');
  await tab.edit(visit, 'Days', 2n);
  await tab.press(visit, 'Send');
  return server;
}

describe("a person's me", () => {
  it('lists the pages their roles admit', async () => {
    const server = createServer(scenarioWorld(build), leaveInstallation);
    const pagesOf = async (person: string) => (await server.me(person)).pages;
    expect(await pagesOf(sara)).toEqual([
      { name: 'leave', title: 'Leave', view: `page:leave:${sara}` },
    ]);
    expect(await pagesOf(ali)).toEqual([]);
    expect(await pagesOf(hana)).toEqual([
      { name: 'team', title: 'Team leave', view: `page:team:${hana}` },
    ]);
  });

  it('lists the chat of the calls they started, and the Inbox views reaching them', {
    timeout: longTestTimeout,
  }, async () => {
    const server = await requested();
    const saraSees = await server.me(sara);
    expect(saraSees.chat.map(({ title }) => title)).toEqual(['Request leave']);
    expect(saraSees.inbox).toEqual([
      expect.objectContaining({ title: 'Leave from 2027-01-05, 2 days', following: true }),
    ]);
    const aliSees = await server.me(ali);
    expect(aliSees.chat).toEqual([]);
    expect(aliSees.inbox).toEqual([
      expect.objectContaining({ title: 'Leave for Sara, 2 days', following: false }),
    ]);
    const hanaSees = await server.me(hana);
    expect({ chat: hanaSees.chat, inbox: hanaSees.inbox }).toEqual({ chat: [], inbox: [] });
  });

  it("refuses opening a placed view that doesn't reach them", {
    timeout: longTestTimeout,
  }, async () => {
    const server = await requested();
    const [asked] = (await server.me(ali)).inbox;
    const reply = await server.post(hana, asked?.view ?? '', { open: true });
    expect(reply).toEqual({ _type: 'Refused', why: 'not yours to open' });
  });

  it("gives TurnsIn views to the role's members in turn, per audience", async () => {
    const approvers = directoryOf([
      { person: { id: 'p1', name: 'P1' }, lang: 'en', roles: ['Approvers'] },
      { person: { id: 'e1', name: 'E1' }, lang: 'en', roles: ['Employees'] },
      { person: { id: 'p2', name: 'P2' }, lang: 'en', roles: ['Approvers'] },
    ]);
    const core = createCore(scenarioWorld(build), { ...leaveInstallation, people: approvers });
    // The extern the app's code places a view through, called as an activation calls it.
    const place = core.externs[externKey(build, 'views._place(')] as (
      ...args: readonly unknown[]
    ) => unknown;
    const turns = { _type: 'TurnsIn', role: { _type: 'Approvers' } };
    const audiences = [turns, { _type: 'AnyOf', role: { _type: 'Employees' } }, turns, turns];
    for (const [i, to] of audiences.entries()) {
      const inbox = { _type: 'Inbox', to, following: false, due: null, remind: null };
      place(`v${i + 1}`, inbox, true, `v${i + 1}`, { instance: 'case' });
    }
    await settlePlaced(core);
    const views = async (person: string) => (await me(core, person)).inbox.map(({ view }) => view);
    expect(await views('p1')).toEqual(['v1', 'v4']);
    expect(await views('p2')).toEqual(['v3']);
    expect(await views('e1')).toEqual(['v2']);
  });

  it("refuses pushes to a view the person hasn't opened", {
    timeout: longTestTimeout,
  }, async () => {
    const server = await requested();
    const [asked] = (await server.me(ali)).inbox;
    const view = asked?.view ?? '';
    expect(() => server.listen(hana, view, () => undefined)).toThrow(NotOpened);
    expect(() => server.listen(ali, view, () => undefined)).toThrow(NotOpened);
    await server.post(ali, view, { open: true });
    expect(server.listen(ali, view, () => undefined)).toBeTypeOf('function');
  });

  it('refuses a person the directory lacks', async () => {
    const server = createServer(scenarioWorld(build), leaveInstallation);
    await expect(server.me('nobody')).rejects.toBeInstanceOf(UnknownPerson);
    await expect(
      server.post('nobody', `page:leave:${sara}`, { open: true }),
    ).rejects.toBeInstanceOf(UnknownPerson);
  });
});
