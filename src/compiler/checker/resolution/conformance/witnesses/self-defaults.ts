/**
 * A trait parameter standing for the type meeting the trait unless written (`C = Self`): a witness
 * is whose such a parameter says (./declared-witness.ts), and an instantiation seeks it as
 * the type itself (../met-instantiations/).
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { isTrait, type Trait, type TraitParameter } from '../../../types/type/traits/trait.ts';
import { writtenDefaultArgument } from '../../../types/written/type-arguments.ts';

/** The trait whose `Self` `parameter` defaults to (`C = Self`); none where it defaults to else. */
export function selfDefaultOf(
  checker: CheckerContext,
  parameter: TraitParameter,
): Trait | undefined {
  const written = writtenDefaultArgument(checker, parameter, new Map());
  return written?.kind === 'parameter' && isTrait(written.declaration)
    ? written.declaration
    : undefined;
}
