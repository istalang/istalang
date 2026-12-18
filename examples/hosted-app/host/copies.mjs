// Running the server's program, and what reaches the copies of its views. `core` is the server's
// state (server.mjs) with its runtime, externs, and the wiring's `doors`.
import { copyKey, inOrder } from './world.mjs';

/** Runs the `start` function over `args` in context `ctx`; the answer to the call. */
export async function activate(core, ctx, { start, args, create = false }) {
  const { world, state, store, program, externs } = core;
  const id = `c${world.tick()}`;
  const before = state.current;
  state.current = ctx;
  state.began = [];
  const a = await program.activate(ctx, {
    call: { id, start, arguments: args, create },
    externs,
    now: world.now(),
  });
  // A copy that began here: its first snapshot, before it mounts, is what browsers resume.
  for (const b of state.began) {
    state.copies.get(copyKey(b.view, b.personId)).first = store.readSnapshot(b.instance);
  }
  state.current = before;
  return a.answers.find((x) => x.call === id);
}

// The reports of one batch to a copy, merged as one reply.
function merge(reports) {
  const merged = { patches: [], needs: [], answers: {}, draft: {}, pressed: null };
  for (const r of reports) {
    merged.patches.push(...r.patches);
    merged.needs = r.needs;
    Object.assign(merged.answers, r.answers);
    Object.assign(merged.draft, r.draft);
    merged.pressed = r.pressed ?? merged.pressed;
  }
  return merged;
}

/** A batch of events to a copy: its reports merged, as one reply. */
export async function feed(core, copy, events) {
  copy.reports = [];
  await activate(core, copy.instance, { start: core.doors.feed, args: [events] });
  return merge(copy.reports);
}

async function deliverTo(core, key, event) {
  const { state } = core;
  const mine = [...state.copies].filter(([k]) => k.startsWith(`${key} `));
  await inOrder(mine, ([, copy]) => feed(core, copy, [event]));
  await inOrder(state.listeners.get(key) ?? [], (listen) => listen(event));
}

/** Delivers what was pushed (new props, a view closing) to every copy of the view and listener. */
export async function deliverPushes(core) {
  const { state } = core;
  for (const key of state.closing.splice(0)) {
    state.closed.add(key);
    state.pushed.push({ key, event: { _type: 'Close' } });
  }
  await inOrder(state.pushed.splice(0), ({ key, event }) => deliverTo(core, key, event));
}
