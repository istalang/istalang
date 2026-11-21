/**
 * A plain function made async where one giving a future of its result is expected (§6.4), the
 * conversion a fit tries first (index.ts): its call then gives a future already resolved, of the
 * expected function's kind.
 */

import { type Futures, madeAsync } from '../../type/function-types.ts';
import type { FunctionType, Type } from '../../type/index.ts';

/** What judging a made-async function reads: the futures, and whether a value fits as it is. */
type AsyncRules = Pick<Futures, 'futureOf' | 'awaitedOf'> & {
  readonly exact: (expected: Type, found: Type) => boolean;
};

/**
 * `source`, a function giving no future, made async where `target`, a function of its parameters
 * giving a future of its result, is expected: calling it gives a future already resolved (§6.4),
 * of `target`'s kind. Undefined where it doesn't fit so.
 */
export function asyncFitOf(
  source: Type,
  target: Type,
  rules: AsyncRules,
): FunctionType | undefined {
  const mode = target.kind === 'function' ? rules.awaitedOf(target.result)?.mode : undefined;
  const made =
    source.kind === 'function' && mode !== undefined ? madeAsync(source, rules, mode) : undefined;
  return made !== undefined && rules.exact(target, made) ? made : undefined;
}
