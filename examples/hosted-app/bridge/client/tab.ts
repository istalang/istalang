/**
 * A tab: one person's runtime, over a store of its own, holding copies of the views they open. The
 * page runs one, and the scenario one per visit.
 *
 * - **Opening** resumes the server's copy from its first snapshot and feeds it the events the
 *   server replied with, so the tab draws the view itself; pushes to the view are fed as they come.
 * - **Edits stay here**: a local edit only patches. What the server's copy must see is posted: the
 *   synced states once they settle, the edits a missing query or a press rests on, and presses.
 *   Pending edits are kept per state and path, the last one winning.
 * - **It reaches no extern** but its copy's reports: everything else is the server's, so reaching
 *   one is a broken app, thrown.
 * - **Feeds take turns** (serially.ts): a page edits as fast as someone types and a push may land
 *   while an edit's feed awaits, and the copy's reports are collected per feed.
 * - **A feed is the one place a drawing changes**, so an open view announces each change there
 *   (`subscribe`, `version`): whoever draws it redraws on that alone, whatever caused the feed.
 */

import { memoryStore } from 'istalang/store';
import { answerEvents, mergedReports } from '../copy-protocol.ts';
import { deploy, externKey, refusingExterns, type World } from '../program/world.ts';
import { serially } from '../serially.ts';
import type { Event, Json, PersonId, Push, Refused, Report, Transport, ViewKey } from '../wire.ts';
import { applyPatch, type Drawing, type Patch } from './drawing.ts';

type Edit = Extract<Event, { readonly _type: 'Edit' }>;

/**
 * What the tab reads of an input a drawing holds (appkit/kit/input.ista): where its edits go, and
 * how long they settle before they sync, in milliseconds; none for a local state.
 */
interface Input {
  readonly key: string;
  readonly path: string;
  readonly syncMs: bigint | null;
}

/** A view open in the tab: its copy, what it draws, and the edits the server's copy hasn't seen. */
export interface OpenedView {
  readonly view: ViewKey;
  readonly instance: string;
  readonly drawing: Drawing;
  /** Edits not yet posted, by state and path, with whether their state syncs. */
  readonly pending: Map<string, { readonly edit: Edit; readonly synced: boolean }>;
  /** How many feeds have changed `drawing`: a new version is a new drawing to show. */
  readonly version: () => number;
  /** Calls `listener` after each feed that changed `drawing`, until the returned function is called. */
  readonly subscribe: (listener: () => void) => () => void;
  /** Stops listening for pushes. */
  readonly close: () => void;
}

/** What hears a push to an open view, once its copy drew it. */
type OnPushed = (push: Push, patches: readonly Patch[]) => void;

/** The pending edits of `opened` that `pick` takes, no longer pending. */
function taken(opened: OpenedView, pick: (edit: Edit, synced: boolean) => boolean): Edit[] {
  const out: Edit[] = [];
  for (const [at, { edit, synced }] of opened.pending) {
    if (pick(edit, synced)) {
      out.push(edit);
      opened.pending.delete(at);
    }
  }
  return out;
}

/** The tab's runtime, over its own store: copies resumed from snapshots, and fed. */
function tabRuntime(world: World) {
  const store = memoryStore();
  const program = deploy(world, store);
  let reports: Report[] = [];
  const externs = {
    ...refusingExterns(world.build, 'A tab'),
    [externKey(world.build, 'views._report(')]: (_view: string, _person: string, got: Report) => {
      reports.push(got);
      return null;
    },
  };
  const serial = serially();
  /** What announces each open view's changes: the tab's own, so no caller announces one. */
  const announce = new WeakMap<OpenedView, () => void>();
  return {
    /** Resumes the copy `instance` from `snapshot`, as an open view whose changes are announced. */
    resume: (view: ViewKey, instance: string, snapshot: string, close: () => void): OpenedView => {
      store.writeSnapshots(new Map([[instance, snapshot]]));
      let version = 0;
      const listeners = new Set<() => void>();
      const opened: OpenedView = {
        view,
        instance,
        drawing: new Map(),
        pending: new Map(),
        version: () => version,
        subscribe: (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        close,
      };
      announce.set(opened, () => {
        version += 1;
        for (const listener of listeners) {
          listener();
        }
      });
      return opened;
    },
    /** A batch of events to a copy: what it reported, its patches drawn. */
    feed: (opened: OpenedView, events: readonly Event[]): Promise<Report> =>
      serial(async () => {
        reports = [];
        await program.activate(opened.instance, {
          call: { id: `b${world.nextId()}`, start: world.build.doors.feed, arguments: [events] },
          externs,
          now: world.clock.now(),
        });
        const report = mergedReports(reports);
        for (const patch of report.patches) {
          applyPatch(opened.drawing, patch);
        }
        if (report.patches.length > 0) {
          announce.get(opened)?.();
        }
        return report;
      }),
  };
}

export type Tab = ReturnType<typeof createTab>;

export function createTab(world: World, transport: Transport, person: PersonId) {
  const { resume, feed } = tabRuntime(world);
  const post = (opened: OpenedView, events: readonly Event[]) =>
    transport.post(person, opened.view, { events });
  return {
    /** Opens `view`; `onPushed` hears each push to it once fed, with the patches it drew. */
    open: async (view: ViewKey, onPushed?: OnPushed): Promise<OpenedView | Refused> => {
      const reply = await transport.post(person, view, { open: true });
      if (reply._type !== 'Opened') {
        return reply._type === 'Refused' ? reply : unreachable(view, reply._type);
      }
      let unlisten: (() => void) | undefined;
      const opened = resume(view, reply.instance, reply.snapshot, () => unlisten?.());
      await feed(opened, reply.events);
      unlisten = transport.listen(person, view, async (push) => {
        onPushed?.(push, (await feed(opened, [push])).patches);
      });
      return opened;
    },

    /** What a local edit drew, and how many answers a query it lacked fetched. */
    edit: async (
      opened: OpenedView,
      input: Input,
      value: Json,
    ): Promise<{ readonly patches: readonly Patch[]; readonly fetched?: number }> => {
      const edit: Edit = { _type: 'Edit', key: input.key, path: input.path, value };
      opened.pending.set(`${input.key} ${input.path}`, { edit, synced: input.syncMs !== null });
      const { patches, needs } = await feed(opened, [edit]);
      if (needs.length === 0) {
        return { patches };
      }
      const reply = await post(opened, [...taken(opened, () => true), { _type: 'Fetch' }]);
      const answers = answerEvents(reply._type === 'Answered' ? reply.answers : {});
      if (answers.length > 0) {
        await feed(opened, answers);
      }
      return { patches, fetched: answers.length };
    },

    /**
     * Posts the synced states' pending edits, or only the state `key`'s, as their debounce firing
     * does: the edits sent.
     */
    settle: async (opened: OpenedView, key?: string): Promise<readonly Edit[]> => {
      const events = taken(opened, (edit, synced) => synced && (key ?? edit.key) === edit.key);
      if (events.length > 0) {
        await post(opened, events);
      }
      return events;
    },

    /** Presses the button at `path`, posting every pending edit before it. */
    press: (opened: OpenedView, path: string) =>
      post(opened, [...taken(opened, () => true), { _type: 'Press', path }]),
  };
}

/** An open answered with anything but its copy or a refusal: a broken server. */
const unreachable = (view: ViewKey, answered: string): never => {
  throw new Error(`Opening ${view} was answered ${answered}.`);
};
