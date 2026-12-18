/**
 * The leave app's scenario: the bridge's server in the mock platform, and a tab per visit, each a
 * runtime over its own store deploying the same build. Everything the app does is ista; this plays
 * Sara, Ali and Hana using it and logs a line per step with the posts and bytes it cost. run.ts
 * prints it; scenario.slow.test.ts holds it to its transcript.
 *
 * - The server runs in-process; the tabs reach it through the transport the caller picks, the
 *   server itself or HTTP, its traffic counted by a transport over that (counting.ts). The steps
 *   that show what reaches whom read the server's and the platform's state directly.
 * - The world stands still: a clock at the epoch that moves only to what it is waited until, ids
 *   counted from one, a seed of zeros, so every run repeats.
 * - Each step takes what an earlier one left it and gives what a later one picks up.
 */

import { ManualClock } from 'istalang/clock';
import { type Build, idCounter, type World } from '../bridge/program/world.ts';
import { createServer, type Server } from '../bridge/server/index.ts';
import type { Transport, ViewKey } from '../bridge/wire.ts';
import { actionRun, pageView } from '../platform/app/slots.ts';
import { createPlatform } from '../platform/index.ts';
import { leaveInstallation, type Member } from '../platform/installation.ts';
import { counting, type Traffic } from './counting.ts';
import { shown, type Visit, type Visitor, visitorOf } from './visitor.ts';

const SEED_BYTES = 32;

type MockPlatform = ReturnType<typeof createPlatform>;

// Day counts the steps type in.
const TOO_MANY_DAYS = 30n;
const SHORT_LEAVE = 3n;
const TWO_DAYS = 2n;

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
}

const { people } = leaveInstallation;
const sara = people.memberOf('person-sara-7f3');
const ali = people.memberOf('a1');
const hana = people.memberOf('h1');

// 1. Sara's Leave page: loaded on the server, her copy begun in the page's context, resumed here.
async function leavePage(s: Stage, tab: Visitor, leaveKey: ViewKey): Promise<Visit> {
  const since = s.mark();
  const home = await tab.open(leaveKey);
  s.log('page:', tab.text(home), s.spent(since));
  return home;
}

// 2. Edits run in the browser: patches only. The request syncs (2s); the rules' toggle is local.
async function localEdits(s: Stage, tab: Visitor, home: Visit) {
  let since = s.mark();
  await tab.edit(home, 'From', '2026-12-20');
  await tab.edit(home, 'Reason', 'rest');
  s.log(
    'days=30:',
    shown(await tab.edit(home, 'Days', TOO_MANY_DAYS)),
    '| rules:',
    shown(await tab.edit(home, 'Show the leave rules', true)),
    s.spent(since),
  );
  s.log('  now:', tab.text(home));
  since = s.mark();
  s.log('settled:', await tab.settle(home), s.spent(since));
}

// 3. A reload: the request is her draft, from the server's copy; the toggle starts closed.
async function reload(s: Stage, leaveKey: ViewKey): Promise<Visit> {
  const since = s.mark();
  const fresh = s.tabOf(sara);
  const home = await fresh.open(leaveKey);
  s.log('reloaded:', fresh.text(home), s.spent(since));
  return home;
}

// 4. Presses, decided by the server's copy: 30 days is refused; 3 days starts the case. Her
// request, followed while the case waits: the case gives it new props when it ends.
async function presses(s: Stage, tab: Visitor, home: Visit): Promise<Visit> {
  s.log('send at 30:', await tab.press(home, 'Send'));
  await tab.edit(home, 'Days', SHORT_LEAVE);
  const since = s.mark();
  s.log('send at 3:', await tab.press(home, 'Send'), s.spent(since));
  const followed = await tab.open(s.placedView('Leave from'));
  s.log('followed:', tab.text(followed));
  return followed;
}

// 5. Ali's Inbox: the approval, his own copy begun by the case. His comment syncs; a reload keeps it.
async function approval(s: Stage, approvalKey: ViewKey): Promise<{ tab: Visitor; asked: Visit }> {
  const tab = s.tabOf(ali);
  const asked = await tab.open(approvalKey);
  s.log('approval:', tab.text(asked));
  await tab.edit(asked, 'Comment', 'enj');
  await tab.edit(asked, 'Comment', 'enjoy');
  const since = s.mark();
  s.log('comment settled:', await tab.settle(asked), s.spent(since));
  const reloaded = await s.tabOf(ali).open(approvalKey);
  s.log('approval reloaded:', tab.text(reloaded));
  return { tab, asked: reloaded };
}

// 6. What may reach a browser: Ali's copy holds the view and its props, never the case's data.
async function whatReaches(s: Stage, approvalKey: ViewKey, tab: Visitor, asked: Visit) {
  const { store, state } = s.server;
  const { id } = sara.person;
  const ctx = state.placed.get(approvalKey)?.ctx ?? '';
  const aliCopy = state.copies.get(approvalKey)?.get(ali.person.id);
  s.log(
    "the case holds Sara's id:",
    store.readSnapshot(ctx)?.includes(id) ?? false,
    "| Ali's copy holds it:",
    aliCopy?.first?.includes(id) ?? false,
  );
  s.log('approve:', await tab.press(asked, 'Approve'));
  s.log('again:', await tab.press(asked, 'Reject'));
}

// 7. The case ended: Sara's followed view got its new props pushed, drawn by her own copy.
function ended(s: Stage, tab: Visitor, followed: Visit) {
  s.log('followed now:', tab.text(followed), `(pushed: ${followed.pushed()} patches)`);
  s.log('rows:', shown(s.platform.rows));
}

// 8. Hana's Team page: its query answered before it opens; each new search one post; a repeat none.
async function teamPage(s: Stage) {
  const tab = s.tabOf(hana);
  const since = s.mark();
  const team = await tab.open(pageView('team', hana.person.id));
  s.log('team:', tab.text(team), s.spent(since));
  const searched = s.mark();
  const person = shown(await tab.edit(team, 'Search', 'person'));
  s.log('search "person":', person, tab.text(team), s.spent(searched));
  const other = s.mark();
  s.log('search "x":', shown(await tab.edit(team, 'Search', 'x')), tab.text(team), s.spent(other));
  const again = s.mark();
  s.log('search "person" again:', shown(await tab.edit(team, 'Search', 'person')), s.spent(again));
  s.log('reset (a button in a computed part):', await tab.press(team, 'Reset'));
  const refused = await s.transport.post(sara.person.id, pageView('team', sara.person.id), {
    open: true,
  });
  s.log(
    'sara opens the team page:',
    shown(refused._type === 'Refused' ? { refused: refused.why } : refused),
  );
}

// 9. The chat: requestLeave shows the form; its request syncs; Send responds once; new props.
async function chat(s: Stage, tab: Visitor, traffic: Traffic) {
  await s.server.call(sara.person.id, actionRun(s.world.build, 'requestLeave'), {});
  const formKey = s.placedView('Request leave');
  const form = await tab.open(formKey);
  await tab.edit(form, 'From', '2027-01-05');
  await tab.edit(form, 'Days', TWO_DAYS);
  await tab.edit(form, 'Reason', 'trip');
  s.log('chat settled:', await tab.settle(form));
  s.log('chat reloaded:', tab.text(await s.tabOf(sara).open(formKey)));
  s.log('send:', await tab.press(form, 'Send'));
  s.log('chat after:', tab.text(await s.tabOf(sara).open(formKey)));
  s.log('send again:', await tab.press(form, 'Send'));
  s.log('total:', traffic);
}

/**
 * What the scenario plays on: a server in `world` and the platform it runs in, and the transport
 * its tabs reach it over.
 */
export interface Setting {
  readonly world: World;
  readonly platform: MockPlatform;
  readonly server: Server;
  readonly transport: Transport;
}

/** The leave app's server in `world`, in the mock platform, its tabs reaching it in-process. */
export function inProcess(world: World): Setting {
  const platform = createPlatform(world, leaveInstallation);
  const server = createServer(world, platform.seam);
  return { world, platform, server, transport: server };
}

/** Runs the scenario on `on`, handing `log` each step's line, as console.log's arguments. */
export async function scenario(on: Setting, log: (...parts: readonly unknown[]) => void) {
  const { world, server, platform } = on;
  const { transport, traffic } = counting(on.transport);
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
  };
  const saraTab = s.tabOf(sara);
  const leaveKey = pageView('leave', sara.person.id);
  await localEdits(s, saraTab, await leavePage(s, saraTab, leaveKey));
  // The tab she reloaded in draws the page; her first tab goes on posting for it.
  const followed = await presses(s, saraTab, await reload(s, leaveKey));
  const approvalKey = placedView('Leave for');
  const { tab: aliTab, asked } = await approval(s, approvalKey);
  await whatReaches(s, approvalKey, aliTab, asked);
  ended(s, saraTab, followed);
  await teamPage(s);
  await chat(s, saraTab, traffic);
  for (const tab of tabs) {
    tab.close();
  }
}
