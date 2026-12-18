/**
 * What a tab posts, checked before anything of it is applied: a tab is a browser, so a post's shape is
 * never trusted, as a view's state isn't. A post of no `Posted` shape is `Malformed` (HTTP's 400).
 * Its patch's operations are the sync's to refuse (sync/document.ts `accepted`); a call's argument
 * and value are JSON its target reads.
 */

import { z } from 'zod';
import type { Posted } from '../wire.ts';

/** A post that isn't one: refused before anything of it is applied. */
export class Malformed extends Error {
  override readonly name = 'Malformed';
}

/** contract/views.ista `Call`. */
const call = z.discriminatedUnion('_type', [
  z.object({ _type: z.literal('Start'), id: z.string(), run: z.string(), arg: z.unknown() }),
  z.object({ _type: z.literal('Deliver'), id: z.string(), view: z.string(), value: z.unknown() }),
]);

const posted = z.object({ base: z.number(), patch: z.array(z.unknown()), calls: z.array(call) });

/** `value` as a post, or `Malformed`. */
export function postedOf(value: unknown): Posted {
  if (!posted.safeParse(value).success) {
    throw new Malformed('A post is a base version, a patch and a list of calls.');
  }
  // As sent, so a call's JSON keeps every integer as the canonical text decoded it.
  return value as Posted;
}
