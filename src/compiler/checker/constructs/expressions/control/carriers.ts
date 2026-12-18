/**
 * What `?` and `!` take a value out of (§12, §10.4), read once for both: a `Result`, an optional,
 * or neither. An optional holding a `Result` is ambiguous, since neither operator can tell whether
 * to take none or an Err from it, so both refuse it (5436).
 */

import type { Checker } from '../../../check.ts';
import { besidePossibleNone } from '../../../types/fitting/unwrapped.ts';
import { membersOf, type Type } from '../../../types/type/index.ts';
import { resultPartsOf } from '../../../types/type/well-known.ts';

/** What an operand of `?` or `!` carries its value in. */
export type Carrier =
  | { readonly kind: 'result'; readonly ok: Type; readonly err: Type }
  | { readonly kind: 'optional'; readonly value: Type }
  | { readonly kind: 'ambiguous' }
  | { readonly kind: 'none' };

/** The carrier of a value of `type`. */
export function carrierOf(
  checker: Pick<Checker, 'wellKnownType' | 'typeRules'>,
  type: Type,
): Carrier {
  const result = resultPartsOf(checker, type);
  if (result !== undefined) {
    return { kind: 'result', ...result };
  }
  const value = besidePossibleNone(type, checker.typeRules);
  if (value === undefined) {
    return { kind: 'none' };
  }
  return membersOf(value).some((member) => resultPartsOf(checker, member) !== undefined)
    ? { kind: 'ambiguous' }
    : { kind: 'optional', value };
}
