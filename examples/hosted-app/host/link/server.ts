/**
 * The server's end of the link (link.ts): the views moved to people, and the browsers connected.
 *
 * - **Records** of moved views persist through a seam the composition root gives (a file beside the
 *   store on Node, memory in tests). A view's snapshot is not copied: it stays in the host's store
 *   under its name, which the host never runs (`runsElsewhere`).
 * - **A retired view keeps its record, marked**: its snapshot is still in the store, and the store
 *   can't forget an instance, so the mark is what keeps the host from ever running it.
 * - **Identity is the only check**, at the one boundary a browser crosses: what it sends up is
 *   parsed as an envelope or refused, taken only from a live view of its session's person, only to
 *   that view's parent, and stamped with that person (`by`), whatever it said. Anything else is
 *   reported, never thrown, so one bad message ends no request handler. The rest is the receiving
 *   ista code's to decide.
 * - A message for a view no browser has open is dropped: the view asks again when opened.
 */

import type { InstanceStore } from 'istalang/store';
import { z } from 'zod';
import type { Envelope, Frame, Link, Moved, Moving, ViewRecord } from './link.ts';

/** A record and whether its view was retired. */
interface Kept extends ViewRecord {
  readonly retired?: true;
}

/** Where the server's end keeps its records. */
export interface Records {
  readonly get: (name: string) => Kept | undefined;
  readonly put: (record: Kept) => void;
  readonly all: () => readonly Kept[];
}

/** One browser connected, as the server sends to it. */
interface Browser {
  readonly send: (frame: Frame) => void;
}

export interface ServerLink extends Link {
  readonly moving: Moving;
  /** `person`'s browser connected: it gets their views, then whatever they are sent. */
  readonly connect: (person: string, browser: Browser) => () => void;
  /** What `person`'s browser sent up: a message, if it parses as one. */
  readonly received: (person: string, sent: unknown) => void;
  /** The views `person` runs. */
  readonly views: (person: string) => readonly ViewRecord[];
}

export interface ServerLinkOptions {
  readonly records: Records;
  readonly store: InstanceStore;
  /** Hands a message the link took to the host. */
  readonly deliver: (envelope: Envelope) => void;
  readonly failed: (instance: string, message: string) => void;
}

/** A message as a browser may send it up: whatever else it holds (`by`) is dropped. */
const sentUp = z.object({ to: z.string(), from: z.string(), body: z.unknown() });

export function serverLink({ records, store, deliver, failed }: ServerLinkOptions): ServerLink {
  const browsers = new Map<string, Set<Browser>>();
  const live = (name: string) => {
    const record = records.get(name);
    return record?.retired === true ? undefined : record;
  };
  const withSnapshot = (record: ViewRecord): Moved => {
    const snapshot = store.readSnapshot(record.name);
    if (snapshot === undefined) {
      throw new Error(`The moved view ${record.name} has no snapshot in the store.`);
    }
    return { ...record, snapshot };
  };
  const toBrowsers = (person: string, frame: Frame) => {
    for (const browser of browsers.get(person) ?? []) {
      browser.send(frame);
    }
  };
  const views = (person: string) =>
    records.all().flatMap((record) => (live(record.name)?.person === person ? [record] : []));

  return {
    carry: (envelope) => {
      const record = live(envelope.to);
      if (record === undefined) {
        failed(envelope.from, `Nothing takes a message to ${envelope.to}.`);
        return;
      }
      toBrowsers(record.person, { kind: 'message', envelope });
    },
    moving: {
      moved: (record) => {
        records.put(record);
        toBrowsers(record.person, { kind: 'moved', view: withSnapshot(record) });
      },
      retired: (name) => {
        const record = live(name);
        if (record !== undefined) {
          records.put({ ...record, retired: true });
          toBrowsers(record.person, { kind: 'retired', name });
        }
      },
      runsElsewhere: (name) => records.get(name) !== undefined,
    },
    connect: (person, browser) => {
      browser.send({ kind: 'views', views: views(person).map(withSnapshot) });
      const connected = browsers.get(person) ?? new Set();
      browsers.set(person, connected.add(browser));
      return () => connected.delete(browser);
    },
    received: (person, sent) => {
      const parsed = sentUp.safeParse(sent);
      const record = parsed.success ? live(parsed.data.from) : undefined;
      if (!parsed.success || record?.person !== person) {
        failed(person, `A browser of ${person} sent what no view of theirs may send.`);
      } else if (parsed.data.to === record.parent) {
        deliver({ ...parsed.data, by: person });
      } else {
        failed(record.name, `A view sends only to its parent, not ${parsed.data.to}.`);
      }
    },
    views,
  };
}

/** Records in memory, for tests and runs that don't outlive their process. */
export function memoryRecords(): Records {
  const kept = new Map<string, Kept>();
  return {
    get: (name) => kept.get(name),
    put: (record) => {
      kept.set(record.name, record);
    },
    all: () => [...kept.values()],
  };
}
