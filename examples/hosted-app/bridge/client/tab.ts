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
import {
  applyPatch,
  type Drawing,
  type InputNode,
  type Patch,
} from '../../appkit/renderer/nodes.ts';
import { answerEvents, mergedReports } from '../copy-protocol.ts';
import { serially } from '../serially.ts';
import type {
  Event,
  Json,
  PersonId,
  Push,
  Refused,
  Reply,
  Report,
  Transport,
  ViewKey,
} from '../wire.ts';
import { deploy, externKey, type HostExterns, refusingExterns, type World } from '../world.ts';

type Edit = Extract<Event, { readonly _type: 'Edit' }>;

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

/** What a local edit drew, and how many answers a query it lacked fetched. */
interface Edited {
  readonly patches: readonly Patch[];
  readonly fetched?: number;
}

export interface Tab {
  /** Opens `view`; `onPushed` hears each push to it once fed, with the patches it drew. */
  readonly open: (view: ViewKey, onPushed?: OnPushed) => Promise<OpenedView | Refused>;
  readonly edit: (opened: OpenedView, input: InputNode, value: Json) => Promise<Edited>;
  /**
   * Posts the synced states' pending edits, or only the state `key`'s, as their debounce firing
   * does: the edits sent.
   */
  readonly settle: (opened: OpenedView, key?: string) => Promise<readonly Edit[]>;
  /** Presses the button at `path`, posting every pending edit before it. */
  readonly press: (opened: OpenedView, path: string) => Promise<Reply>;
}

/** What hears a push to an open view, once its copy drew it. */
type OnPushed = (push: Push, patches: readonly Patch[]) => void;

/** Every extern refusing, but the copy's reports, which go to `onReport`. */
const tabExterns = (world: World, onReport: (report: Report) => void): HostExterns => ({
  ...refusingExterns(world.build, 'A tab'),
  [externKey(world.build, 'views._report(')]: (_view: string, _person: string, report: Report) => {
    onReport(report);
    return null;
  },
});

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

/** A batch of events to a copy: what it reported, its patches drawn. */
type Feed = (opened: OpenedView, events: readonly Event[]) => Promise<Report>;

/** A drawing's changes, counted and announced: what an open view exposes, and what a feed bumps. */
function changesSignal() {
  let version = 0;
  const listeners = new Set<() => void>();
  return {
    version: () => version,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    changed: () => {
      version += 1;
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

/** The tab's runtime, over its own store: copies resumed from snapshots, and fed. */
function tabRuntime(world: World) {
  const store = memoryStore();
  const program = deploy(world, store);
  let reports: Report[] = [];
  const externs = tabExterns(world, (report) => reports.push(report));
  const serial = serially();
  /** What announces each open view's changes, by view: the tab's own, so no caller announces one. */
  const announced = new WeakMap<OpenedView, () => void>();
  const feed: Feed = (opened, events) =>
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
        announced.get(opened)?.();
      }
      return report;
    });
  return {
    /** Resumes the copy `instance` from `snapshot`, as an open view whose changes are announced. */
    resume: (view: ViewKey, instance: string, snapshot: string, close: () => void): OpenedView => {
      store.writeSnapshots(new Map([[instance, snapshot]]));
      const { changed, ...changes } = changesSignal();
      const opened: OpenedView = {
        view,
        instance,
        drawing: new Map(),
        pending: new Map(),
        ...changes,
        close,
      };
      announced.set(opened, changed);
      return opened;
    },
    feed,
  };
}

/** A tab's runtime, and whom it posts for, and over what. */
interface TabOf {
  readonly runtime: ReturnType<typeof tabRuntime>;
  readonly transport: Transport;
  readonly person: PersonId;
}

/** Opens `view` in the tab: its copy resumed, brought to now, and fed every push. */
async function opening(
  { runtime, transport, person }: TabOf,
  view: ViewKey,
  onPushed?: OnPushed,
): Promise<OpenedView | Refused> {
  const reply = await transport.post(person, view, { open: true });
  if (reply._type !== 'Opened') {
    if (reply._type === 'Refused') {
      return reply;
    }
    throw new Error(`Opening ${view} was answered ${reply._type}.`);
  }
  let unlisten: (() => void) | undefined;
  const opened = runtime.resume(view, reply.instance, reply.snapshot, () => unlisten?.());
  await runtime.feed(opened, reply.events);
  unlisten = transport.listen(person, view, async (push) => {
    const { patches } = await runtime.feed(opened, [push]);
    onPushed?.(push, patches);
  });
  return opened;
}

export function createTab(world: World, transport: Transport, person: PersonId): Tab {
  const runtime = tabRuntime(world);
  const { feed } = runtime;
  const post = (opened: OpenedView, events: readonly Event[]) =>
    transport.post(person, opened.view, { events });
  return {
    open: (view, onPushed) => opening({ runtime, transport, person }, view, onPushed),

    edit: async (opened, input, value) => {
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

    settle: async (opened, key) => {
      const events = taken(
        opened,
        (edit, synced) => synced && (key === undefined || edit.key === key),
      );
      if (events.length > 0) {
        await post(opened, events);
      }
      return events;
    },

    press: (opened, path) => post(opened, [...taken(opened, () => true), { _type: 'Press', path }]),
  };
}
