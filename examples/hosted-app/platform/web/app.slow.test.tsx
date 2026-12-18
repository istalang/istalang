/**
 * @vitest-environment happy-dom
 *
 * The page as a person uses it, over the in-process server (bridge/server/), its posts counted
 * (scenario/counting.ts): what a person types, picks and presses, and what the page then shows and
 * posts. What someone else does meanwhile (Ali approving Sara's request) is played by a headless
 * tab (scenario/visitor.ts), as another browser would.
 */

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { leaveBuild } from '../../bridge/program/node.test-kit.ts';
import type { Build } from '../../bridge/program/world.ts';
import type { Server } from '../../bridge/server/index.ts';
import type { Transport } from '../../bridge/wire.ts';
import { counting, type Traffic } from '../../scenario/counting.ts';
import { inProcess, type Setting, scenarioWorld } from '../../scenario/scenario.ts';
import { visitorOf } from '../../scenario/visitor.ts';
import { pageView } from '../app/slots.ts';
import { leaveInstallation, type Member } from '../installation.ts';
import { App } from './app.tsx';

const { people } = leaveInstallation;
const sara = people.memberOf('person-sara-7f3');
const ali = people.memberOf('a1');
const hana = people.memberOf('h1');

/** The request's debounce (leave/live/views/requestForm.ista), and a little more. */
const PAST_THE_DEBOUNCE_MS = 2500;
/** The page's refresh of `me` (app.tsx), and a little more. */
const PAST_THE_POLL_MS = 7000;
const SHORT_LEAVE = 3n;
const HR_RULE = /Requests over 5 days go to HR/u;
const APPROVAL_BUTTONS = /Approve|Reject/u;

let build: Build;
beforeAll(async () => {
  build = await leaveBuild();
}, longTestTimeout);
afterEach(cleanup);

/** A fresh server in the mock platform, and the posts made to it. */
interface Stage extends Setting {
  readonly transport: Transport;
  readonly traffic: Traffic;
}

function staged(): Stage {
  const setting = inProcess(scenarioWorld(build));
  return { ...setting, ...counting(setting.server) };
}

/** The page over `stage`'s server, shown as `person`, in place of any page shown before. */
function show({ world, transport, platform }: Stage, person: Member) {
  cleanup();
  render(
    <App
      me={platform.me}
      people={people.members.map((member) => member.person)}
      transport={transport}
      world={world}
    />,
  );
  fireEvent.change(screen.getByLabelText('Person'), { target: { value: person.person.id } });
}

/** What the person sees in the nav list `heading`. */
const listed = (heading: string) =>
  within(screen.getByRole('navigation', { name: heading }))
    .getAllByRole('button')
    .map((button) => button.textContent);

const typeInto = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** Sara's request for 3 days, sent from her Leave page. */
async function sendRequest() {
  await screen.findByLabelText('Reason');
  typeInto('From', '2026-12-20');
  typeInto('Days', '3');
  typeInto('Reason', 'rest');
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await screen.findByText('Started.');
}

/** The key of the view placed with a title starting `title`. */
function placed(server: Server, title: string) {
  const [view] = [...server.state.placed].find(([, each]) => each.title.startsWith(title)) ?? [];
  if (view === undefined) {
    throw new Error(`No view placed is titled ${title}.`);
  }
  return view;
}

/** Ali approving the request waiting in his Inbox, from a browser of his own. */
async function aliApproves({ world, server }: Stage) {
  const tab = visitorOf(world, server, ali);
  const pressed = await tab.press(await tab.open(placed(server, 'Leave for')), 'Approve');
  if (!pressed?.includes('taken')) {
    throw new Error(`Ali's approval was answered ${pressed}.`);
  }
}

/** Sara's request sent from a browser of her own, waiting in Ali's Inbox. */
async function leaveRequested({ world, server }: Stage) {
  const tab = visitorOf(world, server, sara);
  const home = await tab.open(pageView('leave', sara.person.id));
  await tab.edit(home, 'From', '2026-12-20');
  await tab.edit(home, 'Days', SHORT_LEAVE);
  const sent = await tab.press(home, 'Send');
  if (!sent?.includes('called')) {
    throw new Error(`Sara's request was answered ${sent}.`);
  }
}

/** Sara's request sent and approved, from browsers of their own: her balance is then a row. */
async function leaveTaken(stage: Stage) {
  await leaveRequested(stage);
  await aliApproves(stage);
}

describe("the hosted app page's nav", { timeout: longTestTimeout }, () => {
  it("lists what a person's me holds", async () => {
    const stage = staged();
    show(stage, sara);
    await waitFor(() => expect(listed('Pages')).toEqual(['Leave']));
    await sendRequest();
    await waitFor(() => expect(listed('Following')).toEqual(['Leave from 2026-12-20, 3 days']));
    show(stage, ali);
    await waitFor(() => expect(listed('To do')).toEqual(['Leave for Sara, 3 days']));
    show(stage, hana);
    await waitFor(() => expect(listed('Pages')).toEqual(['Team leave']));
  });
});

describe("edits in the hosted app page's views", { timeout: longTestTimeout }, () => {
  it('draws a local edit with no post', async () => {
    const stage = staged();
    show(stage, sara);
    const rules = await screen.findByLabelText('Show the leave rules');
    const before = stage.traffic.posts;
    fireEvent.click(rules);
    expect(await screen.findByText(HR_RULE)).toBeTruthy();
    expect(stage.traffic.posts).toBe(before);
  });

  it('posts a synced edit once, after its debounce', async () => {
    const stage = staged();
    show(stage, sara);
    await screen.findByLabelText('Reason');
    const before = stage.traffic.posts;
    typeInto('Reason', 're');
    typeInto('Reason', 'rest');
    await new Promise((resolve) => setTimeout(resolve, PAST_THE_DEBOUNCE_MS));
    expect(stage.traffic.posts).toBe(before + 1);
  });

  it("draws a person the app names by id by their profile's name", async () => {
    const stage = staged();
    await leaveTaken(stage);
    show(stage, hana);
    fireEvent.click(await screen.findByRole('button', { name: 'Team leave' }));
    expect(await screen.findByRole('cell', { name: sara.person.name })).toBeTruthy();
    expect(screen.queryByRole('cell', { name: sara.person.id })).toBeNull();
  });

  it('posts for a query the copy lacks, and redraws with its answer', async () => {
    const stage = staged();
    await leaveTaken(stage);
    show(stage, hana);
    fireEvent.click(await screen.findByRole('button', { name: 'Team leave' }));
    const saraCell = { name: sara.person.name };
    expect(await screen.findByRole('cell', saraCell)).toBeTruthy();
    const before = stage.traffic.posts;
    typeInto('Search', 'x');
    await waitFor(() => expect(screen.queryByRole('cell', saraCell)).toBeNull());
    expect(stage.traffic.posts).toBe(before + 1);
  });
});

describe('leaving and what happens elsewhere in the hosted app page', {
  timeout: longTestTimeout,
}, () => {
  it('posts a synced edit at once when its view is left, before its debounce', async () => {
    const stage = staged();
    show(stage, sara);
    await screen.findByLabelText('Reason');
    const before = stage.traffic.posts;
    typeInto('Reason', 'rest');
    expect(stage.traffic.posts).toBe(before);
    show(stage, ali);
    await waitFor(() => expect(stage.traffic.posts).toBe(before + 1), { timeout: 1000 });
  });

  it("lists an Inbox entry someone else's action brought, with no view of the person's open", async () => {
    const stage = staged();
    show(stage, ali);
    expect(await screen.findByText('Nothing to show yet.')).toBeTruthy();
    await leaveRequested(stage);
    await waitFor(() => expect(listed('To do')).toEqual(['Leave for Sara, 3 days']), {
      timeout: PAST_THE_POLL_MS,
    });
  });
});

describe("presses and pushes in the hosted app page's views", { timeout: longTestTimeout }, () => {
  it("shows a press's outcome: refused while an input is in error, else what it started", async () => {
    show(staged(), sara);
    await screen.findByLabelText('Days');
    typeInto('Days', '30');
    expect(await screen.findByText('At most 26')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('An input shows an error')).toBeTruthy();
    await sendRequest();
  });

  it('redraws a followed view when a push gives it new props', async () => {
    const stage = staged();
    show(stage, sara);
    await sendRequest();
    fireEvent.click(await screen.findByRole('button', { name: 'Leave from 2026-12-20, 3 days' }));
    expect(await screen.findByText('Waiting for the approver')).toBeTruthy();
    await aliApproves(stage);
    expect(await screen.findByText('Approved')).toBeTruthy();
  });

  it('says a view is closed once it closes, and draws it inert', async () => {
    const stage = staged();
    await leaveRequested(stage);
    show(stage, ali);
    const [approval = ''] = await waitFor(() => listed('To do'));
    fireEvent.click(screen.getByRole('button', { name: approval }));
    await screen.findByLabelText('Comment');
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect((await screen.findByRole('status')).textContent).toBe('This view is closed.');
    const drawn = [
      ...screen.getAllByRole('button', { name: APPROVAL_BUTTONS }),
      screen.getByLabelText('Comment'),
    ];
    expect(drawn.map((control) => control.matches(':disabled'))).toEqual([true, true, true]);
  });
});
