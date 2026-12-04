/**
 * A type argument's shape bound reported where it is instantiated: the judgment is the condition
 * model's (`meets`), the words `shortfallText`'s, with the implicit `DataKind<"simple">`
 * bound hidden as messages hide it; this module only chooses the diagnostic.
 */

import { meetingEveryBoundAt, type UseSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { conditionOf } from '../../../types/conditions/condition/index.ts';
import { shapeText, shortfallText } from '../../../types/text/condition-text.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Asking } from '../../../types/traits/conditions/meets/asking.ts';
import { shortfallOf } from '../../../types/traits/conditions/meets/index.ts';
import { isSimpleKindBound } from '../../../types/traits/derived/data-kind.ts';
import type { Shape } from '../../../types/type/conditions.ts';
import type { TraitBound, Type } from '../../../types/type/index.ts';

/**
 * Whether `argument` meets `shape`, as a type parameter `site` takes as meeting every bound does,
 * reporting at `site` what it lacks.
 */
export function shapeMetAt(site: UseSite, argument: Type, shape: Shape, asking: Asking): boolean {
  if (meetingEveryBoundAt(site, argument) !== undefined) {
    return true;
  }
  const condition = conditionOf([{ kind: 'shape', shape }], site.checker.typeRules);
  const shortfall = shortfallOf(argument, condition, asking);
  if (shortfall === undefined) {
    return true;
  }
  if (!asking.reportEndless()) {
    const { checker } = site;
    const hidden = (bound: TraitBound) => isSimpleKindBound(checker, bound);
    const lacking = shortfallText(shortfall, { hidden, rules: checker.typeRules });
    const asked = shapeText(shape, hidden);
    site.report((at) => checkerDiagnostics.unmetCondition(at, lacking, typeText(argument), asked));
  }
  return false;
}
