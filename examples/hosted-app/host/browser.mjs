// A browser, one per person: resumes a copy of a view from the server's snapshot, feeds it local
// events, keeps the nodes the reports patch, and posts only what the server's copy must see.
import { applyPatch, inputs, textOf } from './nodes.mjs';
import { bytes } from './world.mjs';

const withoutSync = ({ sync, ...event }) => event;

// A browser reaches no extern but its copy's reports: everything else is the server's.
function browserExterns(world, onReport) {
  const refusing = Object.fromEntries(
    world.externKeys.map((key) => [
      key,
      () => {
        throw new Error(`the browser reached ${key}`);
      },
    ]),
  );
  return {
    ...refusing,
    [world.ext('views._report(')]: (_view, _personId, report) => {
      onReport(report);
      return null;
    },
  };
}

/** A tab's runtime over its own store: `feed` sends a batch to a view's copy and applies the patches. */
function createTab(world, server, p) {
  const { doors } = server;
  const store = world.newStore();
  let reports = [];
  const externs = browserExterns(world, (r) => reports.push(r));
  const program = world.deploy(store);
  // Each report's patches applied in order; the last says what the drawing needs.
  const feed = async (v, events) => {
    reports = [];
    await program.activate(v.instance, {
      call: { id: `b${world.tick()}`, start: doors.feed, arguments: [events] },
      externs,
      now: world.now(),
    });
    const report = {
      patches: reports.flatMap((r) => r.patches),
      needs: reports.at(-1)?.needs ?? [],
    };
    for (const patch of report.patches) {
      applyPatch(v.nodes, patch);
    }
    return report;
  };
  return { store, feed, server, p };
}

const answer = async (tab, v, answers) => {
  if (Object.keys(answers ?? {}).length > 0) {
    await tab.feed(
      v,
      Object.entries(answers).map(([cached, value]) => ({ _type: 'Answer', cached, value })),
    );
  }
};

// The edits the server's copy hasn't seen, the last per (state, path), synced ones apart.
const pendingOf = (v, pick) => {
  const out = [...v.pending.values()].filter(pick);
  for (const e of out) {
    v.pending.delete(`${e.key} ${e.path}`);
  }
  return out;
};

async function open(tab, view) {
  const { server, p } = tab;
  const r = await server.post(view, p, { open: true });
  if (r.refused) {
    return r;
  }
  tab.store.writeSnapshots(new Map([[r.instance, r.snapshot]]));
  const v = { view, instance: r.instance, nodes: new Map(), pending: new Map() };
  await tab.feed(v, r.events);
  v.pushed = 0;
  server.listen(view, async (event) => {
    v.pushed += (await tab.feed(v, [event])).patches.length;
  });
  return v;
}

// A local edit: patches only; a query the drawing lacks posts the edits it rests on and a fetch.
async function edit(tab, v, label, value) {
  const { server, p } = tab;
  const input = [...v.nodes.values()].find((n) => inputs.has(n._type) && n.label === label);
  const event = { _type: 'Edit', key: input.key, path: input.path, value };
  v.pending.set(`${input.key} ${input.path}`, { ...event, sync: input.sync !== null });
  const r = await tab.feed(v, [event]);
  const local = { patches: r.patches.length, bytes: bytes(r.patches) };
  if (r.needs.length > 0) {
    const sent = pendingOf(v, () => true).map(withoutSync);
    const reply = await server.post(v.view, p, { events: [...sent, { _type: 'Fetch' }] });
    await answer(tab, v, reply.answers);
    local.fetched = Object.keys(reply.answers).length;
  }
  return local;
}

// The synced states' debounce firing: their pending edits, in one post.
async function settle({ server, p }, v) {
  const sent = pendingOf(v, (e) => e.sync).map(withoutSync);
  if (sent.length === 0) {
    return 'nothing to sync';
  }
  await server.post(v.view, p, { events: sent });
  return `synced ${sent.length} edit(s), ${bytes(sent)} bytes`;
}

// A press: every pending edit, then the press, at the button's path.
async function press({ server, p }, v, label) {
  const [path] = [...v.nodes].find(([, n]) => n._type === 'Button' && n.label === label) ?? [];
  if (path === undefined) {
    return 'no such button here';
  }
  const sent = pendingOf(v, () => true).map(withoutSync);
  const reply = await server.post(v.view, p, { events: [...sent, { _type: 'Press', path }] });
  return reply.refused ?? reply.pressed;
}

/** `p`'s browser, over the `server`'s door. */
export function createBrowser(world, server, p) {
  const tab = createTab(world, server, p);
  return {
    open: (view) => open(tab, view),
    edit: (v, label, value) => edit(tab, v, label, value),
    settle: (v) => settle(tab, v),
    press: (v, label) => press(tab, v, label),
    text: (v) => textOf(v.nodes),
  };
}
