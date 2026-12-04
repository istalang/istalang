/**
 * Implication as the checker judges it (types/conditions/implication.ts): an exact type meets what
 * it is asked as `meets` (./index.ts) judges any subject, its traits by their witnesses as the
 * asking says. The judge is passed in, so a shape inside `meets` implies through the same
 * question (./shapes.ts) and the module needs no import of `meets`.
 */

import { conditionOf, conjunctionParts } from '../../../conditions/condition/index.ts';
import type { Implying } from '../../../conditions/implication.ts';
import type { Condition } from '../../../type/conditions.ts';
import type { Type } from '../../../type/index.ts';
import type { TypeRules } from '../../../type/type-rules.ts';

/** Implication whose exact types are judged by `holds` (the banner). */
export function implyingThrough(
  rules: TypeRules,
  holds: (subject: Type, condition: Condition) => boolean,
): Implying {
  return {
    rules,
    exactMeets: (exactly, needed) => holds(exactly, conditionOf(conjunctionParts(needed), rules)),
  };
}
