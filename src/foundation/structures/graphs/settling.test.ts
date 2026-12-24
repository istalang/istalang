/** Visiting until nothing waits (settling.ts): in the order's passes, and never without end. */

import { describe, expect, it } from 'vitest';
import { visitUntilSettled } from './settling.ts';

/** The nodes visited, in turn, `next` giving what waits after each visit. */
function visits(order: readonly number[], next: (node: number) => readonly number[]): number[] {
  const visited: number[] = [];
  visitUntilSettled(order, order.slice(0, 1), (node, wait) => {
    visited.push(node);
    next(node).forEach(wait);
  });
  return visited;
}

describe('visitUntilSettled', () => {
  it('visits what follows two paths once, after both', () => {
    const diamonds = (node: number) =>
      node % 3 === 0 ? [node + 1, node + 2] : [3 * Math.ceil(node / 3)];
    const order = Array.from({ length: 31 }, (_, node) => node);
    expect(visits(order, (node) => diamonds(node).filter((each) => each < order.length))).toEqual(
      order,
    );
  });

  it('visits a loop again in another pass', () => {
    let turns = 2;
    const next = (node: number) => {
      if (node < 2) {
        return [node + 1];
      }
      turns -= 1;
      return turns > 0 ? [1] : [];
    };
    expect(visits([0, 1, 2], next)).toEqual([0, 1, 2, 1, 2]);
  });

  it('fails where a node outside the order waits, rather than waiting for ever', () => {
    expect(() => visits([0], () => [7])).toThrow('the order leaves out');
  });
});
