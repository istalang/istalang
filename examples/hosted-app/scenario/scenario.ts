/**
 * The leave app's scenario: the bridge's server in the mock platform, and a tab per visit, each a
 * runtime over its own store deploying the same build. Everything the app does is ista; this plays
 * Sara, Ali and Hana using it and logs a line per step with the posts and bytes it cost, and the
 * calls its posts carried. run.ts prints it; scenario.slow.test.ts holds it to its transcript.
 *
 * - The server runs in-process; the tabs reach it through the transport the caller picks, the
 *   server itself or HTTP, its traffic counted by a transport over that (counting.ts). The steps
 *   that show what reaches whom read the server's and the platform's state directly.
 * - Every input is a door call in the tab and one post; a view's whole state persists with its
 *   document, so a reload keeps every state of it.
 * - The world stands still: a clock at the epoch that moves only to what it is waited until, ids
 *   counted from one, a seed of zeros, so every run repeats.
 * - Each step takes what an earlier one left it and gives what a later one picks up.
 */

import { ManualClock } from 'istalang/clock';
import { encodeJson } from 'istalang/json';
import type { ViewKey } from '../bridge/contract.ts';
import { type Build, idCounter, type World } from '../bridge/program/world.ts';
import { createServer, type Server } from '../bridge/server/index.ts';
import type { Transport } from '../bridge/wire.ts';
import { pageView } from '../platform/app/slots.ts';
import { createPlatform } from '../platform/index.ts';
import { type Installation, leaveInstallation, type Member } from '../platform/installation.ts';
import { type Called, counting, type Traffic } from './counting.ts';
import { shown, type Visitor, visitorOf } from './visitor.ts';

type Visit = Awaited<ReturnType<Visitor['open']>>;

const SEED_BYTES = 32;

type MockPlatform = ReturnType<typeof createPlatform>;

// Day counts the steps type in.
const TOO_MANY_DAYS = 30;
const SHORT_LEAVE = 3;
const TWO_DAYS = 2;

/** The start key of the app's action `name`. */
export function actionRun(build: Build, name: string): string {
  const action = build.app.actions[name];
  if (action === undefined) {
    throw new Error(`The app has no action ${name}.`);
  }
  return action.run;
}

/** The world the scenario runs in, over `build`. */
export const scenarioWorld = (build: Build): World => ({
  build,
  clock: new ManualClock(),
  nextId: idCounter(),
  seed: new Uint8Array(SEED_BYTES),
});

/** What every step reaches. */
interface Stage {
  readonly log: (...parts: readonly unknown[]) => void;
  readonly server: Server;
  readonly platform: MockPlatform;
  readonly transport: Transport;
  readonly world: World;
  readonly tabOf: (member: Member) => Visitor;
  /** The key of the view placed with a title starting `title`. */
  readonly placedView: (title: string) => ViewKey;
  readonly mark: () => Traffic;
  readonly spent: (since: Traffic) => string;
  /** The calls posts carried since `since` was marked, as lines. */
  readonly calls: (since: Traffic) => string;
}

const { people } = leaveInstallation;
const sara = people.memberOf('person-sara-7f3');
const ali = people.memberOf('a1');
const hana = people.memberOf('h1');

// 1. Sara's Leave page: her instance spawned in the page's context, restored and fed here.
async function leavePage(s: Stage, tab: Visitor, leaveKey: ViewKey): Promise<Visit> {
  const since = s.mark();
  const home = await tab.open(leaveKey);
  s.log('page:', tab.text(home), s.spent(since));
  return home;
}

// 2. Edits run in the tab, each one door call and one post of its diff.
async function edits(s: Stage, tab: Visitor, home: Visit) {
  const since = s.mark();
  await tab.edit(home, 'From', '2026-12-20');
  await tab.edit(home, 'Reason', 'rest');
  s.log(
    'days=30:',
    await tab.edit(home, 'Days', TOO_MANY_DAYS),
    '| rules:',
    await tab.edit(home, 'Show the leave rules', true),
    s.spent(since),
  );
  s.log('  now:', tab.text(home));
}

// 3. A reload: the page's document is her draft, every state of it.
async function reload(s: Stage, leaveKey: ViewKey): Promise<Visit> {
  const since = s.mark();
  const fresh = s.tabOf(sara);
  const home = await fresh.open(leaveKey);
  s.log('reloaded:', fresh.text(home), s.spent(since));
  return home;
}

// 4. Presses, decided in the tab: 30 days is refused there; 3 days starts the case. Her request,
// followed while the case waits.
async function presses(s: Stage, tab: Visitor, home: Visit): Promise<Visit> {
  s.log('send at 30:', await tab.press(home, 'Send'));
  await tab.edit(home, 'Days', SHORT_LEAVE);
  const since = s.mark();
  s.log('send at 3:', await tab.press(home, 'Send'), s.calls(since), s.spent(since));
  const followed = await tab.open(s.placedView('Leave from'));
  s.log('followed:', tab.text(followed));
  return followed;
}

// 5. Ali's Inbox: the approval, his own instance begun in the case. His comment is his draft.
async function approval(s: Stage, approvalKey: ViewKey): Promise<{ tab: Visitor; asked: Visit }> {
  const tab = s.tabOf(ali);
  const asked = await tab.open(approvalKey);
  s.log('approval:', tab.text(asked));
  await tab.edit(asked, 'Comment', 'enj');
  await tab.edit(asked, 'Comment', 'enjoy');
  const reloaded = await s.tabOf(ali).open(approvalKey);
  s.log('approval reloaded:', tab.text(reloaded));
  return { tab, asked: reloaded };
}

// 6. What may reach a browser: Ali's document holds the view and its props, never the case's data.
// His response goes to the case, which takes one; the case then closes the view.
async function whatReaches(s: Stage, approvalKey: ViewKey, tab: Visitor, asked: Visit) {
  const { store, state } = s.server;
  const { id } = sara.person;
  const ctx = state.placed.get(approvalKey)?.ctx ?? '';
  const aliDocument = state.docs.get(approvalKey)?.get(ali.person.id)?.document;
  s.log(
    "the case holds Sara's id:",
    store.readSnapshot(ctx)?.includes(id) ?? false,
    "| Ali's document holds it:",
    encodeJson(aliDocument).includes(id),
  );
  const since = s.mark();
  s.log('approve:', await tab.press(asked, 'Approve'), s.calls(since));
  await tab.until(asked, (drawn) => drawn === '(closed)');
  s.log('again:', await tab.press(asked, 'Reject'), tab.text(asked));
}

// 7. The case ended: it released Sara's followed view, which her tab now draws closed.
async function ended(s: Stage, tab: Visitor, followed: Visit) {
  await tab.until(followed, (drawn) => drawn === '(closed)');
  s.log('followed now:', tab.text(followed));
  s.log('rows:', shown(s.platform.rows));
}

// 8. Hana's Team page: its query a call of its slot, answered into the view; a repeat none.
async function teamPage(s: Stage) {
  const tab = s.tabOf(hana);
  const since = s.mark();
  const team = await tab.open(pageView('team', hana.person.id));
  s.log('team:', tab.text(team), s.calls(since), s.spent(since));
  const searched = s.mark();
  await tab.edit(team, 'Search', 'person');
  s.log('search "person":', tab.text(team), s.calls(searched), s.spent(searched));
  const other = s.mark();
  await tab.edit(team, 'Search', 'x');
  s.log('search "x":', tab.text(team), s.calls(other), s.spent(other));
  const again = s.mark();
  await tab.edit(team, 'Search', 'person');
  s.log('search "person" again:', tab.text(team), s.calls(again), s.spent(again));
  const reset = s.mark();
  s.log('reset (a button in a computed part):', await tab.press(team, 'Reset'), s.calls(reset));
  const refused = await s.transport.open(sara.person.id, pageView('team', sara.person.id));
  s.log(
    'sara opens the team page:',
    shown(refused._type === 'Refused' ? { refused: refused.why } : refused),
  );
}

// 9. The chat: requestLeave shows the form; Send responds once; the form's new props say so.
async function chat(s: Stage, tab: Visitor, traffic: Traffic) {
  await s.server.call(sara.person.id, actionRun(s.world.build, 'requestLeave'), {});
  const formKey = s.placedView('Request leave');
  const form = await tab.open(formKey);
  await tab.edit(form, 'From', '2027-01-05');
  await tab.edit(form, 'Days', TWO_DAYS);
  await tab.edit(form, 'Reason', 'trip');
  s.log('chat reloaded:', tab.text(await s.tabOf(sara).open(formKey)));
  const since = s.mark();
  s.log('send:', await tab.press(form, 'Send'), s.calls(since));
  await tab.until(form, (drawn) => drawn.includes('Sent'));
  s.log('chat after:', tab.text(form));
  s.log('chat reloaded after:', tab.text(await s.tabOf(sara).open(formKey)));
  s.log('send again:', await tab.press(form, 'Send'));
  s.log('total:', { posts: traffic.posts });
}

/** A call and its outcome as a line. */
const calledLine = ({ call, outcome }: Called): string => {
  const what = call._type === 'Start' ? `start ${call.run.split('(')[0]}` : 'deliver';
  const value =
    outcome._type === 'Returned' && outcome.value !== null ? ` ${shown(outcome.value)}` : '';
  return `${what} → ${outcome._type}${value}`;
};

/**
 * What the scenario plays on: a server in `world` and the platform it runs in, and the transport
 * its tabs reach it over.
 */
export interface Setting {
  readonly world: World;
  readonly platform: MockPlatform;
  readonly server: Server;
  readonly transport: Transport;
  /** The host failures the server absorbed, in order. */
  readonly failures: readonly Error[];
}

/** The app's server in `world`, in the mock platform over `installation`, reached in-process. */
export function inProcessWith(world: World, installation: Installation): Setting {
  const platform = createPlatform(world, installation);
  const failures: Error[] = [];
  const server = createServer(world, platform.seam, (error) => failures.push(error));
  return { world, platform, server, transport: server, failures };
}

/** The leave app's server in `world`, in the mock platform, its tabs reaching it in-process. */
export const inProcess = (world: World): Setting => inProcessWith(world, leaveInstallation);

/** Runs the scenario on `on`, handing `log` each step's line, as console.log's arguments. */
export async function scenario(on: Setting, log: (...parts: readonly unknown[]) => void) {
  const { world, server, platform } = on;
  const { transport, traffic, called } = counting(on.transport);
  const placedView = (title: string) => {
    const [key] = [...server.state.placed].find(([, view]) => view.title.startsWith(title)) ?? [];
    if (key === undefined) {
      throw new Error(`No view placed is titled ${title}.`);
    }
    return key;
  };
  const tabs: Visitor[] = [];
  const s: Stage = {
    log,
    server,
    platform,
    transport,
    world,
    tabOf: (member) => {
      const tab = visitorOf(world, transport, member);
      tabs.push(tab);
      return tab;
    },
    placedView,
    mark: () => ({ ...traffic }),
    spent: (since) =>
      `[posts ${traffic.posts - since.posts}, up ${traffic.up - since.up} B, down ${traffic.down - since.down} B]`,
    calls: (since) => `{${called.slice(since.calls).map(calledLine).join('; ')}}`,
  };
  const saraTab = s.tabOf(sara);
  const leaveKey = pageView('leave', sara.person.id);
  await edits(s, saraTab, await leavePage(s, saraTab, leaveKey));
  // The tab she reloaded in draws the page; her first tab goes on posting for it.
  const followed = await presses(s, saraTab, await reload(s, leaveKey));
  const approvalKey = placedView('Leave for');
  const { tab: aliTab, asked } = await approval(s, approvalKey);
  await whatReaches(s, approvalKey, aliTab, asked);
  await ended(s, saraTab, followed);
  await teamPage(s);
  await chat(s, saraTab, traffic);
  for (const tab of tabs) {
    tab.close();
  }
}
