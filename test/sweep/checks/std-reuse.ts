/**
 * A program lowered after others over its std, taking over the std's entries they kept
 * (src/compiler/lowering/tables/std/std-lowering.ts), lowers to the Definition it lowers to with
 * nothing kept, whatever order it lowers its entries in: the sweep's compile, made after the
 * subjects before it in its slice, against the same checked program lowered again over a std
 * lowering of its own, the last pending entry first, and optimized as the compiler does.
 */

import { lowerStarts } from '../../../src/compiler/lowering/lower.ts';
import { StdLowering } from '../../../src/compiler/lowering/tables/std/std-lowering.ts';
import { optimize } from '../../../src/compiler/optimizer/index.ts';
import { type Check, type Relowering, reloweredOf } from '../swept.ts';
import { writtenAlikeCheck } from './written-alike.ts';

/** A program lowered and optimized with a std lowering of its own, its functions last first. */
const loweredAlone: Relowering = (checker, main) =>
  optimize(
    lowerStarts(checker, main, undefined, { std: new StdLowering(), order: (count) => count - 1 })
      .definition,
  );

export const stdReuse: Check = writtenAlikeCheck((subject) => reloweredOf(subject, loweredAlone));
