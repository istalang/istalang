/**
 * How the members of a union subject take a condition's alternatives (§8.5), for the two that hold
 * a union to it: the judge assigning members (resolution/meets/members.ts) and implication
 * (../implication.ts), which must agree, so the rule is read here by both.
 */

import type { Alternative } from '../../type/conditions/conditions.ts';

/** Whether `alternative` asks of its subject whole, `in U` or `exactly`, which no member answers. */
export function asksWhole(alternative: Alternative): boolean {
  return (
    alternative.exactly !== undefined ||
    (!('rest' in alternative) && alternative.memberOf !== undefined)
  );
}

/**
 * Whether one member of a union at most takes `alternative`: one asking a shape of a member, so
 * that narrowing to it leaves a struct type.
 */
export function takesOneMember(alternative: Alternative): boolean {
  return !(asksWhole(alternative) || 'rest' in alternative) && alternative.shape !== undefined;
}
