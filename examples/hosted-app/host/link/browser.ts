/**
 * A browser's end of the link (link.ts): it adopts the views moved to its person, drops those
 * retired, and carries every message for an instance it doesn't run up to the server.
 *
 * - On connecting it gets all of its person's views: it adopts those its store lacks and drops what
 *   its store holds that the list lacks (retired while it was away). A view it already holds keeps
 *   its own state: the server's copy is only the view's first.
 * - It moves nothing (no `Moving`), so a view here calling `runAt` or `retire` panics, as any
 *   extern a side doesn't serve.
 */

import type { InstanceStore } from 'istalang/store';
import type { Envelope, Frame, Link, Moved, ViewRecord } from './link.ts';

/** A store that can forget an instance, as a browser does once its view is retired. */
export interface ForgettingStore extends InstanceStore {
  readonly forget: (instance: string) => void;
}

export interface BrowserLink extends Link {
  /** A frame from the server. */
  readonly received: (frame: Frame) => void;
  /** The person's views, as the server last said. */
  readonly views: () => readonly ViewRecord[];
  /** Has `listener` called whenever the views change, connecting included; gives its removal. */
  readonly subscribe: (listener: () => void) => () => void;
}

export interface BrowserLinkOptions {
  readonly store: ForgettingStore;
  /** Sends a message up to the server. */
  readonly up: (envelope: Envelope) => void;
  /** Hands a message for a view here to the host. */
  readonly deliver: (envelope: Envelope) => void;
}

export function browserLink({ store, up, deliver }: BrowserLinkOptions): BrowserLink {
  let views = new Map<string, ViewRecord>();
  const listeners = new Set<() => void>();
  const adopt = ({ snapshot, ...record }: Moved) => {
    if (store.readSnapshot(record.name) === undefined) {
      store.writeSnapshots(new Map([[record.name, snapshot]]));
    }
    views.set(record.name, record);
  };
  /** Applies a frame that changes the views. */
  const changed = (frame: Exclude<Frame, { kind: 'message' }>) => {
    if (frame.kind === 'views') {
      views = new Map();
      frame.views.forEach(adopt);
      for (const name of store.instances().filter((each) => !views.has(each))) {
        store.forget(name);
      }
    } else if (frame.kind === 'moved') {
      adopt(frame.view);
    } else {
      views.delete(frame.name);
      store.forget(frame.name);
    }
  };
  return {
    carry: up,
    received: (frame) => {
      if (frame.kind === 'message') {
        deliver(frame.envelope);
        return;
      }
      changed(frame);
      for (const listener of listeners) {
        listener();
      }
    },
    views: () => [...views.values()],
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
