/**
 * Implication as the checker judges it (types/conditions/implication.ts): an exact type meets what
 * it is asked as `meets` (./index.ts) judges any subject, its traits by their witnesses. The judge
 * is passed in, so a shape inside `meets` implies through the same question (./shapes.ts), and
 * every other asker through the program's root goals (`rootImplying`), which known.ts, beneath
 * `meets`, reaches without importing it.
 */

import type { CheckerContext } from '../../../../contexts/context.ts';
import { searchSite } from '../../../../contexts/use-site.ts';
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

/** Implication as the program's root goals judge it (`RootGoals.meets`). */
export function rootImplying(checker: CheckerContext): Implying {
  const site = searchSite(checker);
  return implyingThrough(checker.typeRules, (subject, condition) =>
    checker.rootGoals.meets(site, subject, condition),
  );
}
