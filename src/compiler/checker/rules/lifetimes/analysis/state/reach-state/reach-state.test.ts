/**
 * The reach state keeps what a value was read out of through every update that hands it on: a
 * value reaching only what another reaches (`link` inside, `share`) holds some of what that one
 * was read out of, whatever paths in between have ended. Reading through a handle keeps reach's
 * direction: what the handle only reaches doesn't come to reach what is read through it.
 */

import { describe, expect, it } from 'vitest';
import { ReachState } from './index.ts';
import { link } from './link.ts';

const [whole, part, held, copy, read] = [0, 1, 2, 3, 4] as const;

/** `held` keeps a part read out of `whole`, and the part's own node then ends. */
function heldPartEnded(): ReachState {
  const reach = new ReachState();
  for (const node of [whole, part, held, copy, read]) {
    reach.fresh(node);
  }
  reach.readThrough(part, whole);
  reach.hold(held, part);
  reach.kill(part);
  return reach;
}

describe('what a value was read out of', () => {
  it('stays known through a link copying only what the value reaches', () => {
    const reach = heldPartEnded();
    link(reach, copy, held, { exact: true, inside: true });
    reach.readThrough(read, copy);
    link(reach, whole, read, { exact: true, inside: false });
    expect(reach.carriedBy(read, whole)).toBe(true);
  });

  it('stays known through a value sharing with what holds it', () => {
    const reach = heldPartEnded();
    reach.share(copy, held);
    link(reach, whole, copy, { exact: true, inside: false });
    expect(reach.carriedBy(copy, whole)).toBe(true);
  });
});

describe('a value read through a handle', () => {
  it('is reached by what shares with the handle, never by what the handle only reaches', () => {
    const [cell, deep, sharer, content] = [0, 1, 2, 3] as const;
    const reach = new ReachState();
    for (const node of [cell, deep, sharer]) {
      reach.fresh(node);
    }
    reach.addReach(cell, deep);
    reach.addReach(sharer, deep);
    reach.share(sharer, cell);
    reach.fresh(content);
    reach.readThrough(content, cell);
    expect([reach.reaches(deep, content), reach.reaches(sharer, content)]).toEqual([false, true]);
  });
});
