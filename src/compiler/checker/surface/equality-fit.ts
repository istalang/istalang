/**
 * Equality compares in a single representation (§10.2, §11.3). Prefer converting the right
 * operand into the left operand's type, then try the opposite direction. A pattern part may
 * already be in a register, so deciding the direction does not require syntax for either side.
 */
import type { Checker } from '../check.ts';
import { type Fit, testedFit } from '../types/fitting/fit/index.ts';
import type { Type } from '../types/type/index.ts';

export function equalityFit(
  checker: Pick<Checker, 'fitOf'>,
  left: Type,
  right: Type,
): { readonly side: 'left' | 'right'; readonly fit: Fit } | undefined {
  const intoLeft = testedFit(checker.fitOf(right, left));
  if (intoLeft !== undefined) {
    return { side: 'right', fit: intoLeft };
  }
  const intoRight = testedFit(checker.fitOf(left, right));
  return intoRight && { side: 'left', fit: intoRight };
}
