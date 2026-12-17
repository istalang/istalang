/**
 * What the system itself reads of its variables while solving and fixing: settled, solved
 * (`solvedIn`) and abandoned sets, and the substitutions fixing proposes. Readers outside the
 * system go through ../system-reading.ts.
 */

import { type Substitution, substitute } from '../../parts/substitution.ts';
import { openKeysIn } from '../../parts/type-parts.ts';
import { membersOf, type OpenKey, openKeyType, type Type } from '../../type/index.ts';
import { errorType } from '../../type/primitives.ts';
import type { Settling } from '../settling/settle.ts';
import { waitedOn } from '../settling/settle-order.ts';
import { reachedFrom, type SystemReading, tentativeOf } from '../system-reading.ts';
import { hasBounds, isAdvice, relativesOf } from '../variable-bounds.ts';
import { producesValue } from '../variables.ts';

/**
 * The variables a value of `type` given the error type leaves nothing to bound
 * (`CallSystem.abandon`): of those it mentions and every one they reach through their bounds and
 * relations, those bounded by nothing, and every expression's placeholder `type` itself mentions
 * that nothing expects anything of yet. A placeholder's own bounds, a lambda's written parameters,
 * say what it gives, never what is expected of it, and whatever abandons an argument (a call no
 * function takes, a literal's item, a spread) is what would have said that, so it is expected of
 * the error type and judged so (constructs/closures/lambdas.ts), its cause reported. One a made call
 * already expects something of (an upper or equal bound) keeps that, though the call gives the
 * error type: `each(fn(m): bump(&m))` where `each`'s inferred result is in error still judges the
 * lambda as an `fn(&Int) -> Unit`. The error type is a fallback only: one bounded on its own still
 * settles by its bounds, reporting what disagrees there.
 */
export function abandonedFrom(type: Type, reading: SystemReading): readonly OpenKey[] {
  const given = new Set(openKeysIn(type).filter(producesValue));
  return [...reachedFrom([type], reading)].filter((variable) => {
    const { equal, lower, upper } = reading.boundsOf(variable);
    const expected = equal !== undefined || upper.length > 0;
    return !expected && (given.has(variable) || lower.length === 0);
  });
}

/**
 * What fixing here takes `variable` as known: what it is fixed as, else itself where another
 * system settles it (`SystemReading.settledElsewhere`), left to that system; undefined while fixing
 * here may still fix it.
 */
export function knownAs(variable: OpenKey, reading: SystemReading): Type | undefined {
  return (
    reading.fixedOf(variable) ??
    (reading.settledElsewhere(variable) ? openKeyType(variable) : undefined)
  );
}

/**
 * What `variable` is taken as found as: given, as a judged placeholder is, or fixed by an equality
 * from the arguments, every variable that mentions fixed too (`SystemReading.fixedOf`); undefined
 * while one isn't. An equality a choice made now fixed is found as it was made: a variable it
 * mentions that the choice held open (system/fixing.ts `headsOnly`) stands for itself until fixed.
 */
export function fixedByBounds(variable: OpenKey, reading: SystemReading): Type | undefined {
  const { equal } = reading.boundsOf(variable);
  const found =
    reading.givenOf(variable) ?? (equal === undefined || isAdvice(equal) ? undefined : equal.type);
  if (found === undefined) {
    return undefined;
  }
  const chosen = reading.givenOf(variable) === undefined && equal?.chosen === true;
  const inside = new Map<OpenKey, Type>();
  for (const other of openKeysIn(found).filter(reading.isVariable)) {
    const fixed = knownAs(other, reading);
    if (fixed !== undefined) {
      inside.set(other, fixed);
    } else if (!chosen) {
      return undefined;
    }
  }
  return inside.size === 0 ? found : substitute(found, inside, reading.fitting);
}

/**
 * `type` with every variable as `solved` has it, the error type for one it hasn't. `solved` holds
 * every variable of the scope and each record is solved through it, so it is copied only where
 * `type` mentions one it lacks.
 */
export function solvedIn(
  type: Type,
  solved: ReadonlyMap<OpenKey, Type> | undefined,
  reading: SystemReading,
): Type {
  const unsolved = openKeysIn(type).filter(
    (variable) => reading.isVariable(variable) && solved?.has(variable) !== true,
  );
  if (unsolved.length === 0) {
    return solved === undefined ? type : substitute(type, solved, reading.fitting);
  }
  const each = new Map(solved);
  for (const variable of unsolved) {
    each.set(variable, errorType);
  }
  return substitute(type, each, reading.fitting);
}

/**
 * What only a default decides of the variables `type` reaches (`reachedFrom`): each one not fixed,
 * bounded by nothing and related to nothing, by the default it settles to (settle.ts rule 5), as
 * `settlingOf` says; nothing a call could choose by until the scope settles.
 */
export function defaultsIn(
  type: Type,
  reading: SystemReading,
  settlingOf: (variable: OpenKey) => Settling,
): ReadonlyMap<OpenKey, Type> {
  const fixed = knownSubstitution(reading, reading.variables());
  const defaults = new Map<OpenKey, Type>();
  for (const variable of reachedFrom([type], reading)) {
    const isFree =
      !hasBounds(reading.boundsOf(variable)) &&
      relativesOf(reading.relatedOf(variable)).length === 0 &&
      knownAs(variable, reading) === undefined;
    const fallback = isFree ? settlingOf(variable).defaultOf(variable, fixed) : undefined;
    if (fallback !== undefined) {
      defaults.set(variable, fallback);
    }
  }
  return defaults;
}

/**
 * What has been found so far for `variables`, as a substitution: the types given, else tentative.
 */
export function tentativeSubstitution(
  reading: SystemReading,
  variables: Iterable<OpenKey>,
): Substitution {
  const found = new Map<OpenKey, Type>();
  for (const variable of variables) {
    const type = reading.givenOf(variable) ?? tentativeOf(variable, reading);
    if (type !== undefined) {
      found.set(variable, type);
    }
  }
  return found;
}

/**
 * What settling `variable` waits on, not fixed yet, as settling them all would order them
 * (settle-order.ts `waitedOn`).
 */
export function settledBefore(variable: OpenKey, reading: SystemReading): readonly OpenKey[] {
  return waitedOn(variable, reading).filter(
    (other) => reading.isVariable(other) && reading.fixedOf(other) === undefined,
  );
}

/** What fixing here takes `variables` as known so far (`knownAs`), as a substitution. */
export function knownSubstitution(
  reading: SystemReading,
  variables: Iterable<OpenKey>,
): Substitution {
  const found = new Map<OpenKey, Type>();
  for (const variable of variables) {
    const type = knownAs(variable, reading);
    if (type !== undefined) {
      found.set(variable, type);
    }
  }
  return found;
}

/** The variables of the system standing at the top of `result`: it itself, or a member of it. */
export function atTopOf(result: Type, reading: SystemReading): ReadonlySet<OpenKey> {
  return new Set(
    membersOf(result).flatMap((member) =>
      member.kind === 'variable' && reading.isVariable(member.variable) ? [member.variable] : [],
    ),
  );
}

/** What `solved` settled each of `variables` to, those it couldn't left out. */
export function settledAmong(
  solved: ReadonlyMap<OpenKey, Type>,
  variables: readonly OpenKey[],
): ReadonlyMap<OpenKey, Type> {
  return new Map(
    variables.flatMap((variable) => {
      const type = solved.get(variable);
      return type === undefined ? [] : [[variable, type] as const];
    }),
  );
}
