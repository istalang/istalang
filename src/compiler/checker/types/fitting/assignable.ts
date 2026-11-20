/**
 * Exact assignability (§4.1, §6.4), which only `Never`, a future of it, the error type and a
 * function's looser header (`functionFits`) widen. A future of `Never` never gives a value, so it
 * is a future of any type, as `Never` is a value of any type. Fitting and inference read it.
 */

import { sameNormalForm } from '../identity/identity.ts';
import { kindAdmits } from '../marks/function-kinds.ts';
import {
  type FunctionRelation,
  type Futures,
  functionFits,
  sendFits,
} from '../type/function-types.ts';
import type { Type } from '../type/index.ts';
import { isPrimitive } from '../type/primitives.ts';

/**
 * Whether a value of type `source` fits where `target` is expected as it is: the same type, a
 * future of `Never` where a future of its kind is, or a function whose sendability is at least
 * `target`'s and whose result fits `target`'s (§4.2, §6.4).
 */
export function isAssignable(
  source: Type,
  target: Type,
  futures: Pick<Futures, 'awaitedOf'>,
): boolean {
  return assignableWith(source, target, futures, {
    marks: (code, callee) => kindAdmits(code, callee, sameNormalForm),
    sends: (declared, given) => sendFits(given, declared, sameNormalForm),
  });
}

/**
 * Whether a value of type `source` stands where `target` is expected invariantly (§8.1), as
 * `isAssignable` says, but a function's mark and sendability its own: a `Shared<sendable fn()>`
 * is no `Shared<fn()>`, whose holders could put a plain function in it.
 */
export function isAssignableInvariantly(
  source: Type,
  target: Type,
  futures: Pick<Futures, 'awaitedOf'>,
): boolean {
  return assignableWith(source, target, futures, { marks: sameNormalForm, sends: sameNormalForm });
}

function assignableWith(
  source: Type,
  target: Type,
  futures: Pick<Futures, 'awaitedOf'>,
  slots: Pick<FunctionRelation, 'marks' | 'sends'>,
): boolean {
  return (
    source.kind === 'error' ||
    target.kind === 'error' ||
    isPrimitive(source, 'Never') ||
    sameNormalForm(source, target) ||
    neverFutureFits(source, target, futures) ||
    (source.kind === 'function' &&
      target.kind === 'function' &&
      functionFits(target, source, {
        parts: sameNormalForm,
        results: (declared, given) => resultAssignable(given, declared, futures),
        ...slots,
      }))
  );
}

/**
 * Whether `source` is a future of `Never`, which never gives a value, and `target` a future of its
 * kind, which the kinds never leave (proposal 8, Rule 4).
 */
function neverFutureFits(
  source: Type,
  target: Type,
  { awaitedOf }: Pick<Futures, 'awaitedOf'>,
): boolean {
  const never = awaitedOf(source);
  const into = awaitedOf(target);
  return (
    never !== undefined &&
    into !== undefined &&
    isPrimitive(never.value, 'Never') &&
    sameNormalForm(never.mode, into.mode)
  );
}

/**
 * Whether a function's result `given` fits as it is where `declared` is: as a value does, but for
 * one that is no future where a future is, which a function giving it goes into only made async
 * (fitting/fit/index.ts), `Never` too: its call never gives the future expected.
 */
function resultAssignable(
  given: Type,
  declared: Type,
  futures: Pick<Futures, 'awaitedOf'>,
): boolean {
  const madeAsync =
    given.kind !== 'error' &&
    futures.awaitedOf(given)?.value === undefined &&
    futures.awaitedOf(declared)?.value !== undefined;
  return !madeAsync && isAssignable(given, declared, futures);
}
