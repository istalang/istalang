/**
 * What the server binds the app's externs to (§17.2): where views are placed, updated and closed,
 * which copies began and what they report (appkit/views.ista), and the installation's data, its
 * settings and its one table store (leave/data, appkit/_store.ista).
 *
 * - An extern runs inside an activation, so it records and returns at once; what follows from it
 *   (settling an audience, pushing new props, closing copies) waits for the activation to end
 *   (copies.ts). A view's context is the instance placing it, as the runtime's call names it.
 * - The table store is a stand-in: `findRows` ignores its query and gives every row, which the
 *   scenario's one balance makes enough.
 */

import type { LiveStart } from 'istalang/live';
import type { Json, PersonId, Report, ViewKey } from '../wire.ts';
import { externKey } from '../world.ts';
import { type Core, isoNow, type Place } from './core.ts';

type HostExterns = NonNullable<LiveStart['externs']>;

/** The call the runtime passes an extern last: the instance making it. */
interface Caller {
  readonly instance: string;
}

/** The leave app's settings at this installation (leave/data/settings.ista). */
const leaveSettings = { yearlyDays: 26n, remindAfter: 'P2D' };

interface RowPatch {
  readonly id: string;
  readonly changes: readonly { readonly field: string; readonly value: Json }[];
}

function storeExterns(core: Core, ext: (part: string) => string): HostExterns {
  const { rows } = core.state;
  return {
    [ext('_store.findRows')]: () => {
      const at = isoNow(core);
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

function viewExterns(core: Core, ext: (part: string) => string): HostExterns {
  const { state } = core;
  return {
    // biome-ignore lint/complexity/useMaxParams: the extern's parameters, then the runtime's call.
    [ext('views._place(')]: (
      key: ViewKey,
      place: Place,
      once: boolean,
      title: string,
      caller: Caller,
    ) => {
      state.placed.set(key, { ctx: caller.instance, place, once, title });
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

/** Every extern the server binds the build's to. */
export function serverExterns(core: Core): HostExterns {
  const ext = (part: string) => externKey(core.world.build, part);
  return {
    ...storeExterns(core, ext),
    ...viewExterns(core, ext),
    [ext('settings.settings')]: () => leaveSettings,
    [ext('balances.balances')]: () => ({ _key: 'balances' }),
  };
}
