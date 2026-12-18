// POST /views/<view>: the server's one way in. `open`: the copy's first snapshot and the events
// that bring it to now (new props, the draft, the first drawing's answers). Else `events` go to
// the server's copy; the reply is its answers and what a press did.
import zlib from 'node:zlib';
import { activate, deliverPushes, feed } from './copies.mjs';
import { bytes, copyKey, j, when } from './world.mjs';

const admits = (who, p) =>
  who._type === 'Everyone' || who.roles.some((r) => p.roles.includes(r._type));

/** What a press did on the server, as the reply's `pressed` line; no field when it did nothing. */
async function pressOutcome(core, view, p, pressed) {
  const { world, state, doors } = core;
  if (pressed?._type === 'Refused') {
    return { pressed: `refused: ${pressed.why}` };
  }
  if (pressed?._type === 'Respond') {
    const shown = state.placed.get(view);
    const respond = { _type: 'Respond', by: p.viewer.person, at: when(), value: pressed.value };
    const taken = (await activate(core, shown.ctx, { start: doors.deliver, args: [view, respond] }))
      .value;
    return { pressed: `responded ${j(pressed.value)} → ${taken ? 'taken' : 'refused'}` };
  }
  if (pressed?._type === 'Call') {
    const ctx = `case-${world.tick()}`;
    const a = await activate(core, ctx, {
      start: pressed.run,
      args: [p.viewer, pressed.arg],
      create: true,
    });
    const line = `called ${pressed.run.split('(')[0]} ${j(pressed.arg)} → ${a?.kind ?? 'running'}`;
    return { pressed: line };
  }
}

// A page, opened in its own context per person.
async function openPage(core, view, p, slot) {
  const { state, live, externs } = core;
  if (!admits(slot.who, p)) {
    return { refused: 'not yours to open' };
  }
  const loaded = await live.start({ function: slot.load, arguments: [p.viewer], externs });
  const props = JSON.parse(loaded.text);
  const create = !state.copies.has(copyKey(view, p.viewer.person.id));
  const fresh = (
    await activate(core, view, {
      start: slot.open,
      args: [p.viewer, props],
      create,
    })
  ).value;
  return { props: fresh ? null : props };
}

// The view a person opens: a page, or a placed view.
async function opening(core, view, p) {
  const { state, app, doors } = core;
  const page = Object.entries(app.pages).find(
    ([name]) => view === `page:${name}:${p.viewer.person.id}`,
  );
  if (page) {
    return openPage(core, view, p, page[1]);
  }
  const shown = state.placed.get(view);
  if (!shown) {
    return { refused: 'no such view' };
  }
  await activate(core, shown.ctx, {
    start: doors.deliver,
    args: [view, { _type: 'Open', viewer: p.viewer }],
  });
  return { props: shown.props ?? null };
}

async function postOpen(core, view, p) {
  const o = await opening(core, view, p);
  if ('refused' in o) {
    return o;
  }
  const copy = core.state.copies.get(copyKey(view, p.viewer.person.id));
  const props = o.props ? [{ _type: 'Props', props: o.props }] : [];
  const redraw = copy.report ? { _type: 'Redraw' } : { _type: 'Mount' };
  const r = await feed(core, copy, [...props, redraw, { _type: 'Fetch' }]);
  const draft = Object.entries(r.draft).map(([key, value]) => ({
    _type: 'Edit',
    key,
    path: '',
    value,
  }));
  const answers = Object.entries(r.answers).map(([cached, value]) => ({
    _type: 'Answer',
    cached,
    value,
  }));
  const reply = {
    snapshot: copy.first,
    instance: copy.instance,
    events: [...props, { _type: 'Mount' }, ...draft, ...answers],
  };
  core.world.traffic.down += zlib.brotliCompressSync(copy.first).length + bytes(reply.events);
  return reply;
}

async function postEvents(core, view, p, events) {
  const { state, world } = core;
  const copy = state.copies.get(copyKey(view, p.viewer.person.id));
  if (!copy) {
    return { refused: 'not open' };
  }
  if (state.closed.has(view)) {
    return { refused: 'the view is closed' };
  }
  const r = await feed(core, copy, events);
  const reply = { answers: r.answers, ...(await pressOutcome(core, view, p, r.pressed)) };
  await deliverPushes(core);
  world.traffic.down += bytes(reply.answers);
  return reply;
}

/** The door of the server `core`. */
export function createDoor(core) {
  const { traffic } = core.world;
  return (view, p, { open = false, events = [] }) => {
    traffic.posts += 1;
    traffic.up += bytes(events) + view.length;
    return open ? postOpen(core, view, p) : postEvents(core, view, p, events);
  };
}
