/**
 * A program lowered after others over its std, taking over the std's entries they kept
 * (src/compiler/lowering/tables/std/std-lowering.ts), lowers to the Definition it lowers to with
 * nothing kept, whatever order it lowers its entries in: the sweep's compile, made after the
 * subjects before it in its slice, against the same checked program lowered again over a std
 * lowering of its own, the last pending entry first, and optimized as the compiler does.
 */

import { expect } from 'vitest';
import { lower } from '../../../src/compiler/lowering/lower.ts';
import { StdLowering } from '../../../src/compiler/lowering/tables/std/std-lowering.ts';
import { optimize } from '../../../src/compiler/optimizer/index.ts';
import { encodedDefinitionOf } from '../../golden/pipeline/index.ts';
import type { ProgramSubject } from '../../golden/subjects.ts';
import {
  type Check,
  encodedOf,
  heldNamingItsFile,
  type Relowering,
  reloweredOf,
} from '../swept.ts';

/** A program lowered and optimized with a std lowering of its own, its functions last first. */
const loweredAlone: Relowering = (checker, main) =>
  optimize(lower(checker, main, { std: new StdLowering(), order: (count) => count - 1 }));

function loweredAlike(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  return heldNamingItsFile(subject, (each) => {
    const alone = reloweredOf(each, loweredAlone);
    expect(encodedDefinitionOf(alone).hash).toBe(encodedOf(each).hash);
    return 1;
  });
}

export const stdReuse: Check = { holds: { stating: loweredAlike, example: loweredAlike } };
