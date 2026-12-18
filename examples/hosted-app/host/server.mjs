// The server: views placed by the code (`_place`), each person's copy of a view (`_began`), the
// copy's first snapshot (taken before it mounts), and one way in, `post` (door.mjs). A press's
// response goes to the showing code's door; a call starts its own context.
import { activate, deliverPushes } from './copies.mjs';
import { createDoor } from './door.mjs';
import { copyKey, when } from './world.mjs';

const YEARLY_DAYS = 26n;

// The fake store's findRows ignores filters, so the rows start empty.
function storeExterns({ ext }, rows) {
  return {
    [ext('_store.findRows')]: () =>
      Promise.resolve(
        rows.map((r) => ({ id: r.id, created: when(), updated: when(), data: r.data })),
      ),
    [ext('_store.insertRow')]: (_op, _table, row) => {
      rows.push({ id: `row${rows.length + 1}`, data: { ...row } });
      return Promise.resolve(`row${rows.length}`);
    },
    [ext('_store.updateRow')]: (_op, patch) => {
      const r = rows.find((x) => x.id === patch.id);
      for (const c of patch.changes) {
        r.data[c.field] = c.value;
      }
      return Promise.resolve(true);
    },
  };
}

// The views' externs: where views are placed and updated, which copies began, what they report.
function viewExterns({ ext }, state) {
  return {
    [ext('views._place(')]: (key, place, once, title) => {
      state.placed.set(key, { ctx: state.current, place, once, title });
      return { key };
    },
    [ext('views._update(')]: (key, title, props) => {
      Object.assign(state.placed.get(key), { title, props });
      state.pushed.push({ key, event: { _type: 'Props', props } });
      return null;
    },
    [ext('views.dispose(')]: (handle) => {
      state.closing.push(handle.key);
      return null;
    },
    [ext('views._began(')]: (view, personId, instance) => {
      state.began.push({ view, personId, instance });
      state.copies.set(copyKey(view, personId), { instance, reports: [] });
      return null;
    },
    [ext('views._report(')]: (view, personId, report) => {
      const c = state.copies.get(copyKey(view, personId));
      c.report = report;
      c.reports.push(report);
      return null;
    },
  };
}

/**
 * The server over `world`, for the build whose wiring gives `app` and `doors`; `live` starts a
 * function in the server's runtime.
 */
export function createServer(world, { live, app, doors }) {
  const store = world.newStore();
  const rows = [];
  const state = {
    placed: new Map(), // view key → { ctx, place, once, title, props? }
    copies: new Map(), // copyKey → { instance, first, report, reports }
    current: undefined,
    began: [],
    // New props, and closing, reach every copy of the view: the server's here, each browser's
    // through what it listens on (a real host's push).
    pushed: [],
    closing: [],
    closed: new Set(),
    listeners: new Map(),
  };
  const externs = {
    ...storeExterns(world, rows),
    ...viewExterns(world, state),
    [world.ext('settings.settings')]: () => ({ yearlyDays: YEARLY_DAYS, remindAfter: 'P2D' }),
    [world.ext('balances.balances')]: () => ({ _key: 'balances' }),
  };
  const core = { world, state, store, program: world.deploy(store), externs, app, doors, live };
  return {
    doors,
    rows,
    store,
    placed: state.placed,
    copies: state.copies,
    listen: (key, f) => state.listeners.set(key, [...(state.listeners.get(key) ?? []), f]),
    async activate(ctx, start, args, create) {
      const a = await activate(core, ctx, { start, args, create });
      await deliverPushes(core);
      return a;
    },
    post: createDoor(core),
  };
}
