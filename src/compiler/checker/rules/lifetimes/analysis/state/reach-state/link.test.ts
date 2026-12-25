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

const [holder, whole, value, deep, named] = [0, 1, 2, 3, 4] as const;

/**
 * `value`, a part of `whole`, reaches `deep`, which `named` may be (a variable in the cell a
 * closure reaches); unseen code reaches `holder`.
 */
function escapedHolder(): ReachState {
  const reach = ReachState.relatingNothing();
  for (const node of [holder, whole, value, deep, named]) {
    reach.fresh(node);
  }
  reach.addAlias(value, whole);
  reach.addReach(value, deep);
  reach.addAlias(deep, named);
  reach.markEscaped(holder);
  return reach;
}

describe('a write into a holder unseen code reaches', () => {
  it('hands that code the value written, and the whole it may be', () => {
    const reach = escapedHolder();
    link(reach, holder, value, { exact: true, inside: false });
    expect(new Set(reach.leaked())).toEqual(new Set([whole, value, deep]));
  });

  // Nor what that may be: a closure's captured variable, handed over for being reached, read as
  // held a second time by code running meanwhile (a false 5231 in the std's rpc tests).
  it('hands it only what the value reaches where only that lands', () => {
    const reach = escapedHolder();
    link(reach, holder, value, { exact: true, inside: true });
    expect(reach.leaked()).toEqual([deep]);
  });
});
