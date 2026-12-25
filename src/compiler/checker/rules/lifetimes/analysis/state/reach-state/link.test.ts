/**
 * A write into a holder unseen code reaches hands that code what lands there, no more: a write of
 * only what the value reaches (`inside`) hands on what it reaches, never the value, nor the wholes
 * it was read out of. Handed whole, a part of an `esc` parameter a callee related to another part
 * read as leaked, so no word held it, and unseen code run later related the parameter's parts by
 * their types: a keep its callers had to answer for (a false 5180).
 */

import { describe, expect, it } from 'vitest';
import { ReachState } from './index.ts';
import { link } from './link.ts';

const [holder, whole, value, deep] = [0, 1, 2, 3] as const;

/** `value`, a part of `whole`, reaches `deep`; unseen code reaches `holder`. */
function escapedHolder(): ReachState {
  const reach = ReachState.relatingNothing();
  for (const node of [holder, whole, value, deep]) {
    reach.fresh(node);
  }
  reach.addAlias(value, whole);
  reach.addReach(value, deep);
  reach.markEscaped(holder);
  return reach;
}

describe('a write into a holder unseen code reaches', () => {
  it('hands that code the value written, and the whole it may be', () => {
    const reach = escapedHolder();
    link(reach, holder, value, { exact: true, inside: false });
    expect(new Set(reach.leaked())).toEqual(new Set([whole, value, deep]));
  });

  it('hands it only what the value reaches where only that lands', () => {
    const reach = escapedHolder();
    link(reach, holder, value, { exact: true, inside: true });
    expect(reach.leaked()).toEqual([deep]);
  });
});
