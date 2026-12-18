/**
 * What the server binds the app's externs to (§17.2): where views are placed, updated and closed,
 * which copies began and what they report (appkit/views.ista), the one table store
 * (appkit/_store.ista), and the installation's data (installation.ts).
 *
 * - An extern runs inside an activation, so it records and returns at once; what follows from it
 *   (settling an audience, pushing new props, closing copies) waits for the activation to end
 *   (copies.ts). A view's context is the instance placing it, as the runtime's call names it.
 * - The table store is a stand-in: `findRows` ignores its query and gives every row, which the
 *   scenario's one balance makes enough.
 */

import type { Json, PersonId, Report, ViewKey } from '../wire.ts';
import { externKey, type HostExterns, type World } from '../world.ts';
import { type CoreState, isoAt, type Place } from './core.ts';
import type { Installation } from './installation.ts';

/** The call the runtime passes an extern last: the instance making it. */
interface Caller {
  readonly instance: string;
}

interface RowPatch {
  readonly id: string;
  readonly changes: readonly { readonly field: string; readonly value: Json }[];
}

function storeExterns(world: World, state: CoreState, ext: (part: string) => string): HostExterns {
  const { rows } = state;
  return {
    [ext('_store.findRows')]: () => {
      const at = isoAt(world.clock.now());
      return Promise.resolve(rows.map(({ id, data }) => ({ id, created: at, updated: at, data })));
    },
    [ext('_store.insertRow')]: (_op: string, _table: string, data: Record<string, Json>) => {
      const id = `row${rows.length + 1}`;
      rows.push({ id, data: { ...data } });
      return Promise.resolve(id);
    },
    [ext('_store.updateRow')]: (_op: string, patch: RowPatch) => {
      const row = rows.find(({ id }) => id === patch.id);
      for (const { field, value } of patch.changes) {
        if (row !== undefined) {
          row.data[field] = value;
        }
      }
      return Promise.resolve(row !== undefined);
    },
  };
}

function viewExterns(world: World, state: CoreState, ext: (part: string) => string): HostExterns {
  return {
    // biome-ignore lint/complexity/useMaxParams: the extern's parameters, then the runtime's call.
    [ext('views._place(')]: (
      key: ViewKey,
      place: Place,
      once: boolean,
      title: string,
      caller: Caller,
    ) => {
      const at = world.clock.now();
      state.placed.set(key, { ctx: caller.instance, at, place, once, title, reminders: [] });
      state.placedNow.push(key);
      return { key };
    },
    [ext('views._update(')]: (key: ViewKey, title: string, props: Json) => {
      const placed = state.placed.get(key);
      if (placed !== undefined) {
        placed.title = title;
        placed.props = props;
      }
      state.pushed.push({ view: key, push: { _type: 'Props', props } });
      return null;
    },
    [ext('views.dispose(')]: ({ key }: { readonly key: ViewKey }) => {
      state.closed.add(key);
      state.pushed.push({ view: key, push: { _type: 'Close' } });
      return null;
    },
    [ext('views._began(')]: (view: ViewKey, person: PersonId, instance: string) => {
      const copy = { instance, mounted: false, reports: [] };
      const copies = state.copies.get(view) ?? new Map();
      copies.set(person, copy);
      state.copies.set(view, copies);
      state.begunNow.push(copy);
      return null;
    },
    [ext('views._report(')]: (view: ViewKey, person: PersonId, report: Report) => {
      const copy = state.copies.get(view)?.get(person);
      if (copy !== undefined) {
        copy.mounted = true;
        copy.reports.push(report);
      }
      return null;
    },
  };
}

/** Every extern the server binds the build's to, recording into `state`. */
export function serverExterns(
  world: World,
  state: CoreState,
  installation: Installation,
): HostExterns {
  const ext = (part: string) => externKey(world.build, part);
  const data = Object.entries(installation.data).map(([part, read]) => [ext(part), read]);
  return {
    ...storeExterns(world, state, ext),
    ...viewExterns(world, state, ext),
    ...Object.fromEntries(data),
  };
}
