/**
 * A `Transport` counting what crosses it: posts, and bytes up and down as the text HTTP sends
 * (bridge/sync/document.ts `text`), uncompressed; and each call a post carried, with the outcome the
 * server gave it. The scenario's instrumentation, so no other transport counts anything.
 */

import { encodeJson } from 'istalang/json';
import type { Call, Outcome } from '../bridge/contract.ts';
import type { Transport } from '../bridge/wire.ts';

export interface Traffic {
  up: number;
  down: number;
  posts: number;
  /** How many calls posts carried. */
  calls: number;
}

/** A call a post carried, and what came of it. */
export interface Called {
  readonly call: Call;
  readonly outcome: Outcome;
}

/** `inner`, counting into `traffic` and recording into `called`. */
export function counting(inner: Transport) {
  const traffic: Traffic = { up: 0, down: 0, posts: 0, calls: 0 };
  const called: Called[] = [];
  const transport: Transport = {
    ...inner,
    open: async (person, view) => {
      const opened = await inner.open(person, view);
      traffic.down += encodeJson(opened).length;
      return opened;
    },
    post: async (person, view, posted) => {
      traffic.posts += 1;
      traffic.up += encodeJson(posted).length;
      const reply = await inner.post(person, view, posted);
      traffic.down += encodeJson(reply).length;
      if (reply._type === 'Accepted') {
        for (const { id, outcome } of reply.results) {
          const call = posted.calls.find((each) => each.id === id);
          if (call !== undefined) {
            called.push({ call, outcome });
            traffic.calls += 1;
          }
        }
      }
      return reply;
    },
  };
  return { transport, traffic, called };
}
