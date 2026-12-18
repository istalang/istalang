/**
 * A `Transport` counting what crosses it: posts, and bytes up and down as JSON, an opened copy's
 * snapshot as brotli compresses it, as HTTP sends it. The scenario's instrumentation, so no other
 * transport counts anything.
 */

import { brotliCompressSync } from 'node:zlib';
import { jsonText } from '../appkit/renderer/json.ts';
import { type ByType, byType } from '../appkit/renderer/variants.ts';
import type { Reply, Transport } from '../host/wire.ts';

export interface Traffic {
  up: number;
  down: number;
  posts: number;
}

const bytes = (value: unknown) => jsonText(value).length;

const bytesDown: ByType<Reply, number> = {
  Opened: ({ snapshot, events }) => brotliCompressSync(snapshot).length + bytes(events),
  Answered: ({ answers }) => bytes(answers),
  Refused: () => 0,
};

/** `inner`, counting into `traffic`. */
export function counting(inner: Transport): {
  readonly transport: Transport;
  readonly traffic: Traffic;
} {
  const traffic: Traffic = { up: 0, down: 0, posts: 0 };
  return {
    traffic,
    transport: {
      ...inner,
      post: async (person, view, body) => {
        traffic.posts += 1;
        traffic.up += bytes('events' in body ? body.events : []) + view.length;
        const reply = await inner.post(person, view, body);
        traffic.down += byType(bytesDown, reply);
        return reply;
      },
    },
  };
}
