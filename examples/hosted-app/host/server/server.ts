/**
 * The server: the executor of every context and the views it moves to people, and the HTTP endpoint
 * their browsers talk to it through, a hono app (messaging-design.md §5).
 *
 * - `GET /messages` streams a browser's events (server-sent events): `views`, all of its person's
 *   views with their snapshots, on connecting and whenever one is moved or retired; and `message`,
 *   a message for one of those views. `POST /messages` takes one message up from a view.
 * - **Identity is the only check**, at the one boundary a browser crosses: a message is taken only
 *   from a live view of the session's person, only to that view's parent, and stamped with that
 *   person (`by`), whatever it said. The rest is the receiving ista code's to decide.
 * - A message for a view no browser has open is dropped: the view asks again when opened.
 */

import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { decodeJson } from 'istalang/json';
import { z } from 'zod';
import { createExecutor, type Executor, type ExecutorOptions } from '../executor/executor.ts';
import { peopleOf } from './people.ts';

export interface ServerOptions extends Omit<ExecutorOptions, 'forward' | 'movedViews'> {
  /** The person whose session a request belongs to, or none. */
  readonly personOf: (request: Request) => string | undefined;
}

const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const BAD_REQUEST = 400;
const NO_CONTENT = 204;

/** A message as a view sends it up: whatever else it holds (`by`) is dropped. */
const sentUp = z.object({ to: z.string(), from: z.string(), body: z.unknown() });

export function createServer(options: ServerOptions) {
  const { personOf, failed } = options;
  const people = peopleOf(options.store, (name) => executor.forget(name));
  const executor: Executor = createExecutor({
    ...options,
    movedViews: people.movedViews,
    forward: (message) =>
      people.sendToView(message) ||
      failed(message.from, `Nothing takes a message to ${message.to}.`),
  });
  const app = new Hono()
    .get('/messages', (c) => {
      const person = personOf(c.req.raw);
      return person === undefined
        ? c.body(null, UNAUTHORIZED)
        : streamSSE(c, (browser) => people.serve(person, browser));
    })
    .post('/messages', async (c) => {
      const person = personOf(c.req.raw);
      if (person === undefined) {
        return c.body(null, UNAUTHORIZED);
      }
      const sent = sentUp.safeParse(jsonOf(await c.req.text()));
      if (!sent.success) {
        return c.body(null, BAD_REQUEST);
      }
      const view = people.live(sent.data.from);
      if (view?.person !== person || sent.data.to !== view.parent) {
        failed(person, `A browser of ${person} sent what no view of theirs may send.`);
        return c.body(null, FORBIDDEN);
      }
      executor.send({ ...sent.data, by: person });
      return c.body(null, NO_CONTENT);
    });
  return {
    executor,
    app,
    viewsOf: people.viewsOf,
    idle: executor.idle,
    busy: executor.busy,
    sent: people.sent,
  };
}

/** `text` decoded as JSON, integers exact, or none when it isn't JSON. */
function jsonOf(text: string): unknown {
  try {
    return decodeJson(text);
  } catch {
    return undefined;
  }
}
