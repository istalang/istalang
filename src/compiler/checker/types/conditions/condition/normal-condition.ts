/**
 * A condition made of its alternatives (./index.ts): each kept once by key, one another implies
 * dropped, the rest in the order written, its key computed once asked. Every constructor of a
 * condition ends here, so its normal form's last steps have one home. The order is kept because an
 * `or` case binds from the first alternative matching (proposal 22 decision 33); the key sorts it,
 * as `A or B` and `B or A` are one condition.
 */

import type { Condition, Conjunction } from '../../type/conditions/conditions.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import { conjunctionImplies, recordImplying } from '../implication.ts';
import { byMeaning, conditionKey, conjunctionKey } from './keys.ts';

/**
 * A condition of `alternatives`, each kept once by key, in the order written, with its key; one
 * another implies from the record alone adds no type beside it and goes: `A & B or A` is `A`.
 */
export function normalCondition(alternatives: readonly Conjunction[], rules: TypeRules): Condition {
  if (alternatives.length === 1 && alternatives[0] !== undefined) {
    return keyedCondition([alternatives[0]]);
  }
  const byKey = new Map<string, Conjunction>();
  for (const alternative of alternatives) {
    const key = conjunctionKey(alternative, byMeaning);
    if (!byKey.has(key)) {
      byKey.set(key, alternative);
    }
  }
  const implying = recordImplying(rules);
  // An alternative finding variables binds them, which one absorbing it wouldn't: it stays.
  const implies = (first: Conjunction, second: Conjunction) =>
    first.variables.length === 0 &&
    second.variables.length === 0 &&
    conjunctionImplies(first, second, implying);
  // Of two alternatives implying each other, the one first by key stays. One key per meaning holds
  // but for traits: the record takes a trait to imply only itself (`recordImplying`), as every rule
  // relating traits (Sendable implying Inert, a trait's variance, a generic witness) reads the
  // checker, which may read the binder whose condition is being built.
  const absorbed = ([key, alternative]: readonly [string, Conjunction]) =>
    [...byKey].some(
      ([other, general]) =>
        other !== key &&
        implies(alternative, general) &&
        (other < key || !implies(general, alternative)),
    );
  const kept = [...byKey].filter((entry) => !absorbed(entry));
  return keyedCondition(kept.map(([, alternative]) => alternative));
}

/** A condition of `normal`, alternatives already in normal form. */
export function keyedCondition(normal: readonly Conjunction[]): Condition {
  let key: string | undefined;
  return {
    alternatives: normal,
    // Keyed once asked: most conditions are read, never compared.
    get key() {
      key ??= conditionKey({ alternatives: normal }, byMeaning);
      return key;
    },
  };
}
