/**
 * What checking a construct that could fail to match gives the walk of a pattern that may fail
 * (§11.3): the tests lowering runs and what it takes (taking/takes.ts), or `refused` after a
 * report, which refuses the pattern (walk/index.ts `WalkedPattern.refused`). A target has none, so
 * the walk refuses those constructs there.
 */

import { neverTest, type PatternTest } from '../../../../surface/patterns/checked-tests.ts';
import type { Type } from '../../../../types/type/index.ts';
import { nothingShape } from '../../exhaustiveness/shape-forms.ts';
import type { ValuePart } from '../taking/parts.ts';
import { type KindTake, shapedTake } from '../taking/takes.ts';

/** What a refutable construct gives the walk: its tests, and what it takes (taking/takes.ts). */
export interface Leaf {
  readonly tests: readonly PatternTest[];
  readonly take: KindTake;
}

/** A construct its part's type rules out (§11.3): it never matches, so it covers nothing. */
export const ruledOutLeaf: Leaf = { tests: [neverTest], take: shapedTake(nothingShape) };

/**
 * What a pattern selects of its part before taking it apart (../selecting/selections.ts): its test,
 * the part the rest of the pattern takes, the type it selects, of the part's own type
 * (walk/taking/takes.ts), and whether the selection says all there is to match, so the rest is not
 * taken apart. One its part's type rules out (§11.3) is `ruledOut` instead: the pattern never
 * matches there.
 */
export interface Selection {
  readonly test: PatternTest;
  readonly part: ValuePart;
  readonly selects: Type;
  readonly decided: boolean;
}
