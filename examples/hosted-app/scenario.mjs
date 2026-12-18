// The leave app's scenario on istalang's host API: one server and a browser per person, each a
// runtime over its own store, deploying the same build. Everything the app does is ista; this is
// the host (host/): the server (placed views, each person's copy, one way in, `post`), and a
// browser per person (resumes a copy from the server's snapshot, feeds it local events).
// `run.mjs` runs it over a build and prints each step; test/hosted-app.slow.test.ts asserts it.
import { createBrowser } from './host/browser.mjs';
import { createServer } from './host/server.mjs';
import { createWorld, j } from './host/world.mjs';

// The roles the installation binds people to.
const person = (id, name, roles) => ({ viewer: { person: { id, name }, lang: 'en' }, roles });
const sara = person('person-sara-7f3', 'Sara', ['Employees']);
const ali = person('a1', 'Ali', ['Approvers']);
const hana = person('h1', 'Hana', ['Hr']);

// Day counts the steps type in.
const TOO_MANY_DAYS = 30n;
const SHORT_LEAVE = 3n;
const TWO_DAYS = 2n;

// 1. Sara's Leave page: loaded on the server, her copy begun in the page's context, resumed here.
async function leavePage(s) {
  const since = s.mark();
  s.sara = s.tabOf(sara);
  s.leaveKey = `page:leave:${sara.viewer.person.id}`;
  s.home = await s.sara.open(s.leaveKey);
  s.log('page:', s.sara.text(s.home), s.spent(since));
}

// 2. Edits run in the browser: patches only. The request syncs (2s); the rules' toggle is local.
async function localEdits(s) {
  let since = s.mark();
  await s.sara.edit(s.home, 'From', '2026-12-20');
  await s.sara.edit(s.home, 'Reason', 'rest');
  s.log(
    'days=30:',
    j(await s.sara.edit(s.home, 'Days', TOO_MANY_DAYS)),
    '| rules:',
    j(await s.sara.edit(s.home, 'Show the leave rules', true)),
    s.spent(since),
  );
  s.log('  now:', s.sara.text(s.home));
  since = s.mark();
  s.log('settled:', await s.sara.settle(s.home), s.spent(since));
}

// 3. A reload: the request is her draft, from the server's copy; the toggle starts closed.
async function reload(s) {
  const since = s.mark();
  s.home = await s.tabOf(sara).open(s.leaveKey);
  s.log('reloaded:', s.sara.text(s.home), s.spent(since));
}

// 4. Presses, decided by the server's copy: 30 days is refused; 3 days starts the case. Her
// request, followed while the case waits: the case gives it new props when it ends.
async function presses(s) {
  s.log('send at 30:', await s.sara.press(s.home, 'Send'));
  await s.sara.edit(s.home, 'Days', SHORT_LEAVE);
  const since = s.mark();
  s.log('send at 3:', await s.sara.press(s.home, 'Send'), s.spent(since));
  s.followed = await s.sara.open(s.placedView('Leave from'));
  s.log('followed:', s.sara.text(s.followed));
}

// 5. Ali's Inbox: the approval, his own copy begun by the case. His comment syncs; a reload keeps it.
async function approval(s) {
  s.approvalKey = s.placedView('Leave for');
  s.ali = s.tabOf(ali);
  s.asked = await s.ali.open(s.approvalKey);
  s.log('approval:', s.ali.text(s.asked));
  await s.ali.edit(s.asked, 'Comment', 'enj');
  await s.ali.edit(s.asked, 'Comment', 'enjoy');
  const since = s.mark();
  s.log('comment settled:', await s.ali.settle(s.asked), s.spent(since));
  s.asked = await s.tabOf(ali).open(s.approvalKey);
  s.log('approval reloaded:', s.ali.text(s.asked));
}

// 6. What may reach a browser: Ali's copy holds the view and its props, never the case's data.
async function whatReaches(s) {
  const { server } = s;
  const aliCopy = server.copies.get(`${s.approvalKey} ${ali.viewer.person.id}`);
  s.log(
    "the case holds Sara's id:",
    server.store.readSnapshot(server.placed.get(s.approvalKey).ctx).includes(sara.viewer.person.id),
    "| Ali's copy holds it:",
    aliCopy.first.includes(sara.viewer.person.id),
  );
  s.log('approve:', await s.ali.press(s.asked, 'Approve'));
  s.log('again:', await s.ali.press(s.asked, 'Reject'));
}

// 7. The case ended: Sara's followed view got its new props pushed, drawn by her own copy.
function ended(s) {
  s.log('followed now:', s.sara.text(s.followed), `(pushed: ${s.followed.pushed} patches)`);
  s.log('rows:', j(s.server.rows));
}

// 8. Hana's Team page: its query answered before it opens; each new search one post; a repeat none.
async function teamPage(s) {
  const tab = s.tabOf(hana);
  const since = s.mark();
  const team = await tab.open(`page:team:${hana.viewer.person.id}`);
  s.log('team:', tab.text(team), s.spent(since));
  const searched = s.mark();
  s.log(
    'search "person":',
    j(await tab.edit(team, 'Search', 'person')),
    tab.text(team),
    s.spent(searched),
  );
  const other = s.mark();
  s.log('search "x":', j(await tab.edit(team, 'Search', 'x')), tab.text(team), s.spent(other));
  const again = s.mark();
  s.log('search "person" again:', j(await tab.edit(team, 'Search', 'person')), s.spent(again));
  s.log('reset (a button in a computed part):', await tab.press(team, 'Reset'));
  s.log(
    'sara opens the team page:',
    j(await s.server.post(`page:team:${sara.viewer.person.id}`, sara, { open: true })),
  );
}

// 9. The chat: requestLeave shows the form; its request syncs; Send responds once; new props.
async function chat(s) {
  const { app, server } = s;
  await server.activate('tool-1', app.actions.requestLeave.run, [sara.viewer, {}], true);
  const formKey = s.placedView('Request leave');
  const form = await s.sara.open(formKey);
  await s.sara.edit(form, 'From', '2027-01-05');
  await s.sara.edit(form, 'Days', TWO_DAYS);
  await s.sara.edit(form, 'Reason', 'trip');
  s.log('chat settled:', await s.sara.settle(form));
  s.log('chat reloaded:', s.sara.text(await s.tabOf(sara).open(formKey)));
  s.log('send:', await s.sara.press(form, 'Send'));
  s.log('chat after:', s.sara.text(await s.tabOf(sara).open(formKey)));
  s.log('send again:', await s.sara.press(form, 'Send'));
  s.log('total:', s.world.traffic);
}

/**
 * Runs the scenario: `live` is the built program, `whole` the whole build's interface body,
 * `wiring` the constants of the build naming `app` and `doors`; `log` gets each step's line.
 */
export async function scenario({
  createRuntime,
  memoryStore,
  stdNatives,
  live,
  whole,
  wiring,
  log,
}) {
  const app = wiring['/pkg/app.app'].value;
  const doors = wiring['/lib/appkit/views.doors'].value;
  const world = createWorld({ createRuntime, memoryStore, stdNatives, live, whole });
  const server = createServer(world, { live, app, doors });
  const { traffic } = world;
  const s = {
    log,
    world,
    app,
    server,
    tabOf: (p) => createBrowser(world, server, p),
    placedView: (title) => [...server.placed].find(([, v]) => v.title.startsWith(title))?.[0],
    mark: () => ({ ...traffic }),
    spent: (since) =>
      `[posts ${traffic.posts - since.posts}, up ${traffic.up - since.up} B, down ${traffic.down - since.down} B]`,
  };
  // The steps run in this order: each leaves in `s` what the next ones pick up.
  await leavePage(s);
  await localEdits(s);
  await reload(s);
  await presses(s);
  await approval(s);
  await whatReaches(s);
  ended(s);
  await teamPage(s);
  await chat(s);
}
