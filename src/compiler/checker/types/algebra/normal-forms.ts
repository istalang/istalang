/**
 * A type built again from its children in normal form, whichever path rebuilds it: substitution
 * (../parts/type-parts.ts `mapChildren`), closing a recursive graph (recursion/closing.ts) and the
 * merge after it (recursion/index.ts) all go through this one dispatch to the constructors
 * (index.ts), so none normalizes a union, meet or difference by its own rule.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { DifferenceType, MeetType, Type, UnionType } from '../type/index.ts';
import type { AlgebraRules } from './algebra-rules.ts';
import { differenceOf, meetOfAll, unionOf } from './index.ts';

/**
 * A union, meet or difference built again from `children` (in `typeChildren`'s order) through its
 * constructor, so it is a normal form whatever path rebuilt it; undefined for any other type.
 */
export function normalFormFrom(
  type: UnionType | MeetType | DifferenceType,
  children: readonly Type[],
  rules: AlgebraRules,
): Type;
export function normalFormFrom(
  type: Type,
  children: readonly Type[],
  rules: AlgebraRules,
): Type | undefined;
export function normalFormFrom(
  type: Type,
  children: readonly Type[],
  rules: AlgebraRules,
): Type | undefined {
  switch (type.kind) {
    case 'union':
      return unionOf(children, rules);
    case 'meet':
      return meetOfAll(children, rules);
    case 'difference': {
      const [of, minus] = children;
      if (of === undefined || minus === undefined) {
        return unreachable('A difference was rebuilt from fewer parts.');
      }
      return differenceOf(of, minus, rules);
    }
    default:
      return undefined;
  }
}
