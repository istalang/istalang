/**
 * What a tab posts, checked before anything of it is applied: a tab is a browser, so a post's shape is
 * never trusted, as a view's state isn't. A post of no `Posted` shape is `Malformed` (HTTP's 400).
 * Its patch's operations are the sync's to refuse (sync/document.ts `accepted`).
 */

import type { Call } from '../contract.ts';
import type { Posted } from '../wire.ts';

/** A post that isn't one: refused before anything of it is applied. */
export class Malformed extends Error {
  override readonly name = 'Malformed';
}

const isText = (value: unknown): value is string => typeof value === 'string';

/** Whether `value` is a `Call` (contract/views.ista): what a tab posted is checked, never trusted. */
function isCall(value: unknown): value is Call {
  const call = (value ?? {}) as Partial<Record<string, unknown>>;
  return (
    isText(call.id) &&
    ((call._type === 'Start' && isText(call.run)) ||
      (call._type === 'Deliver' && isText(call.view)))
  );
}

/** Whether `value` is a list of calls, as a post must carry. */
const areCalls = (value: unknown): value is readonly Call[] =>
  Array.isArray(value) && value.every(isCall);

/** `value` as a post, or `Malformed`. */
export function postedOf(value: unknown): Posted {
  const posted = (value ?? {}) as Partial<Record<string, unknown>>;
  if (typeof posted.base !== 'number' || !Array.isArray(posted.patch) || !areCalls(posted.calls)) {
    throw new Malformed('A post is a base version, a patch and a list of calls.');
  }
  return value as Posted;
}
