/**
 * What a node is at each grain (type-facts/reach.ts), as parameter words see it: one fact the
 * analysis reads wherever code nobody sees may keep what it is given, never a per-grain flag.
 */

import type { Grain } from '../../type-facts/reach.ts';

/**
 * Whether `grain`'s nodes are values parameter words speak of (proposal 25B, rule 4): a word
 * promises a value isn't kept, never that the handles it reaches aren't, which a kept copy shares.
 * So at the `nodes` grain code nobody sees keeps only what words let it, and a closure's captures
 * go where it goes; at the `handles` grain, whose nodes stand for handles, it may keep anything it
 * is given, and every capture leaks.
 */
export function nodesAreValues(grain: Grain): boolean {
  return grain === 'nodes';
}
