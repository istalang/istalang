/**
 * The page's end of the mock platform's route (server.ts): a person's `me`, read over HTTP. Apart
 * from the server's end, which reaches Node, so the page bundles only this.
 */

import type { PersonId } from '../../bridge/contract.ts';
import { fetched } from '../../bridge/http/client.ts';
import type { Me } from '../me.ts';

/** `me` read from the API at `base`. */
export const httpMe =
  (base: string) =>
  async (person: PersonId): Promise<Me> =>
    (await (await fetched(`${base}/people/${encodeURIComponent(person)}/me`)).json()) as Me;
