/**
 * A call's arguments as its callee's entry takes them (proposal 25B, rule 3;
 * definition/instructions/calls.ts `handed`): the call hands some over, those its static type says
 * a `mut` or `esc` parameter takes, while the entry it reaches owns those its own parameters say
 * (run tables' `owns`). A function doing less with an argument fits where one doing more is
 * expected (§6.4), so the two may differ, and this squares them: an argument the entry owns that
 * the call didn't hand over is held for it, and one the call handed over that the entry borrows,
 * an extern's or a plainer function's, is let go of once the call returns; a panic lets go of it as
 * a frame it unwinds through does (`Lifetimes.unwound`).
 */

import type { Value } from '../../../definition/values/values.ts';
import type { Lifetimes } from '../holders/lifetimes/index.ts';

/** A call's arguments, by position: those it hands over, and those its callee's entry owns. */
interface Taking {
  readonly passed: readonly Value[];
  readonly handed: readonly number[];
  readonly owns: readonly number[];
}

/** What `call` gives, `taking`'s arguments held and let go of around it (the banner). */
export function calledTaking(
  lifetimes: Pick<Lifetimes, 'hold' | 'letGo' | 'unwound'>,
  { passed, handed, owns }: Taking,
  call: () => unknown,
): unknown {
  for (const at of owns) {
    if (at < passed.length && !handed.includes(at)) {
      lifetimes.hold(passed[at]);
    }
  }
  const borrowed = handed.filter((at) => !owns.includes(at));
  if (borrowed.length === 0) {
    return call();
  }
  const values = borrowed.map((at) => passed[at]);
  let given: unknown;
  try {
    given = call();
  } catch (error) {
    lifetimes.unwound(error, ...values);
    throw error;
  }
  lifetimes.letGo(...values);
  return given;
}
