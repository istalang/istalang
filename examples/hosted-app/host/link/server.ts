/**
 * The server's end of the link (link.ts): the views moved to people, and the browsers connected.
 *
 * - **Records** of moved views persist through a seam the composition root gives (a file beside the
 *   store on Node, memory in tests). A view's snapshot is not copied: it stays in the host's store
 *   under its name, which the host never runs (`runsElsewhere`).
 * - **A retired view keeps its record, marked**: its snapshot is still in the store, and the store
 *   can't forget an instance, so the mark is what keeps the host from ever running it.
 * - **Identity is the only check**: a message from a browser is taken only from a view its session's
 *   person runs, only to that view's parent, and stamped with that person (`by`), whatever it said.
 *   Everything else is the receiving ista code's to decide.
 * - A message for a view no browser has open is dropped: the view asks again when opened.
 */

import type { InstanceStore } from 'istalang/store';
import type { Envelope, Frame, Link, Moved, ViewRecord } from './link.ts';

/** A record and whether its view was retired. */
export interface Kept extends ViewRecord {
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
  /** `person`'s browser connected: it gets their views, then whatever they are sent. */
  readonly connect: (person: string, browser: Browser) => () => void;
  /** A frame from `person`'s browser. */
  readonly received: (person: string, frame: Frame) => void;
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

export function serverLink({ records, store, deliver, failed }: ServerLinkOptions): ServerLink {
  const browsers = new Map<string, Set<Browser>>();
  const live = (name: string) => {
    const record = records.get(name);
    return record?.retired === true ? undefined : record;
  };
  const withSnapshot = (record: ViewRecord): Moved => ({
    ...record,
    snapshot: store.readSnapshot(record.name) ?? '',
  });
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
    connect: (person, browser) => {
      browser.send({ kind: 'views', views: views(person).map(withSnapshot) });
      const connected = browsers.get(person) ?? new Set();
      browsers.set(person, connected.add(browser));
      return () => connected.delete(browser);
    },
    received: (person, frame) => {
      const record = frame.kind === 'message' ? live(frame.envelope.from) : undefined;
      if (frame.kind !== 'message' || record?.person !== person) {
        failed(person, `A browser of ${person} sent what no view of theirs may send.`);
        return;
      }
      if (frame.envelope.to !== record.parent) {
        failed(record.name, `A view sends only to its parent, not ${frame.envelope.to}.`);
        return;
      }
      deliver({ ...frame.envelope, by: person });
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
