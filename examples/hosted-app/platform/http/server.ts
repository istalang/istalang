/**
 * The mock platform's one route over HTTP, beside the bridge's under the example's API path:
 * `GET /people/:person/me` → `Me` as JSON, an unknown person 404 (bridge/http/server.ts
 * `handlerOf`). The backend mounts it; client.ts is the other end.
 */

import type { PersonId } from '../../bridge/contract.ts';
import { type Call, handlerOf, matched, OK, sendJson } from '../../bridge/http/server.ts';
import type { Me } from '../me.ts';

const mePath = /^\/people\/(?<person>[^/]+)\/me$/u;

/** `me` served at its path; every other request left to the next handler. */
export const meHandler = (me: (person: PersonId) => Promise<Me>) =>
  handlerOf(async (call: Call) => {
    const person = matched(mePath, call)?.person;
    if (person === undefined || call.request.method !== 'GET') {
      return false;
    }
    sendJson(call.response, OK, await me(person));
    return true;
  });
