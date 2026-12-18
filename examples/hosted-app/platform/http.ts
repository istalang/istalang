/**
 * The mock platform's one route over HTTP, beside the bridge's under the example's API path:
 * `GET /people/:person/me` → `Me` as JSON, an unknown person 404 (bridge/http/server.ts `handlerOf`).
 * Both ends are here: the backend mounts the handler, the page reads `me` through the client.
 */

import { fetched } from '../bridge/http/client.ts';
import { type Call, handlerOf, OK, sendJson } from '../bridge/http/server.ts';
import type { PersonId } from '../bridge/wire.ts';
import type { Me } from './me.ts';

const mePath = /^\/people\/(?<person>[^/]+)\/me$/u;

/** `me` served at its path; every other request left to the next handler. */
export const meHandler = (me: (person: PersonId) => Promise<Me>) =>
  handlerOf(async ({ request, response }: Call) => {
    const person = mePath.exec(new URL(request.url ?? '/', 'http://localhost').pathname)?.groups
      ?.person;
    if (person === undefined || request.method !== 'GET') {
      return false;
    }
    sendJson(response, OK, await me(decodeURIComponent(person)));
    return true;
  });

/** `me` read from the API at `base`. */
export const httpMe =
  (base: string) =>
  async (person: PersonId): Promise<Me> =>
    (await (await fetched(`${base}/people/${encodeURIComponent(person)}/me`)).json()) as Me;
