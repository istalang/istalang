/**
 * A condition a type argument doesn't meet, reported where it is instantiated: the judgment is the
 * condition model's (`meets`), the words `shortfallText`'s, spelled as `conditionSpelling` spells a
 * subject's conditions; this module only chooses the diagnostic.
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import type { UseSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { ConditionSpelling } from '../../../types/text/condition-text.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { conditionSpelling } from '../../../types/traits/constraints/spelling.ts';
import type { Shortfall } from '../../../types/type/conditions/shortfalls.ts';
import type { Type } from '../../../types/type/index.ts';
import { type ShortfallWording, shortfallText } from './wording.ts';

/** A condition an argument doesn't meet: what it lacks, and how the condition is worded. */
export interface UnmetCondition {
  readonly argument: Type;
  readonly shortfall: Shortfall;
  readonly asked: (spelling: ConditionSpelling) => string;
}

/** Reports at `site` that `argument` lacks `shortfall` to meet what `asked` words. */
export function reportUnmetCondition(
  site: UseSite,
  { argument, shortfall, asked }: UnmetCondition,
): void {
  const wording = shortfallWording(site.checker, argument);
  const lacking = shortfallText(shortfall, wording, argument);
  site.report((at) =>
    checkerDiagnostics.unmetCondition(at, lacking, typeText(argument), asked(wording)),
  );
}

/** How a message words what `subject` lacks: its conditions as `conditionSpelling` spells them. */
export function shortfallWording(checker: CheckerContext, subject: Type): ShortfallWording {
  return { ...conditionSpelling(checker, subject), rules: checker.typeRules };
}
