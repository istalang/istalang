/**
 * The variants of an enum a value may hold (proposal 19, Rule 3), the one home of what they mean
 * beside the value's type (../../contexts/narrowing.ts `Known`). A variant is no type (§5.3), so
 * they are names, of the enum the value's type is or holds: the type itself, or the one enum
 * member of a union (`Decision?`, `Decision | Int`). Which enum that is is derived from the type
 * wherever asked (`enumOf`, types/algebra/constructors-of.ts), never stored, so a test narrowing
 * the union to its enum, or away from it, keeps or drops them by the type alone. Undefined means
 * any of them.
 */

import type { Known, Variants } from '../../contexts/narrowing.ts';
import type { AlgebraRules } from '../../types/algebra/algebra-rules.ts';
import { enumOf } from '../../types/algebra/constructors-of.ts';
import { differenceOf } from '../../types/algebra/index.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import type { Type } from '../../types/type/index.ts';

/**
 * `known` as its variants say it: no variant left means no value of its enum, so the type loses
 * the enum, or is `Never` where it is the enum; variants of no enum the type holds say nothing.
 */
export function normalizedKnown(rules: AlgebraRules, known: Known): Known {
  const enumType = known.variants === undefined ? undefined : enumOf(rules, known.type);
  if (enumType === undefined) {
    return { type: known.type };
  }
  return known.variants?.size === 0 ? { type: differenceOf(known.type, enumType, rules) } : known;
}

/** Whether values of `first` and of `second` are of one enum, so their variants compare. */
export function ofOneEnum(rules: AlgebraRules, first: Type, second: Type): boolean {
  const enumOfFirst = enumOf(rules, first);
  const enumOfSecond = enumOf(rules, second);
  return (
    enumOfFirst !== undefined &&
    enumOfSecond !== undefined &&
    sameNormalForm(enumOfFirst, enumOfSecond)
  );
}

/** The variants both allow: those of both, either one where the other allows any. */
export function meetVariants(
  first: Variants | undefined,
  second: Variants | undefined,
): Variants | undefined {
  if (first === undefined || second === undefined) {
    return first ?? second;
  }
  return new Set([...first].filter((name) => second.has(name)));
}

/** The variants any of `each` allows; any where one of them allows any. */
export function joinVariants(each: readonly (Variants | undefined)[]): Variants | undefined {
  const names: string[] = [];
  for (const variants of each) {
    if (variants === undefined) {
      return undefined;
    }
    names.push(...variants);
  }
  return new Set(names);
}

/** The one variant of `variants`, where there is one: the variant tests proved a value holds. */
export function provenVariantOf(variants: Variants | undefined): string | undefined {
  const [only, ...others] = variants ?? [];
  return others.length === 0 ? only : undefined;
}
