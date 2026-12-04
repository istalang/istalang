/**
 * A condition a type argument doesn't meet, reported where it is instantiated: the judgment is the
 * condition model's (`meets`), the words `shortfallText`'s, with the implicit `DataKind<"simple">`
 * bound hidden as messages hide it; this module only chooses the diagnostic.
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import type { UseSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { type ShortfallWording, shortfallText } from '../../../types/text/condition-text.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { isSimpleKindBound } from '../../../types/traits/derived/data-kind.ts';
import type { Shortfall } from '../../../types/type/conditions.ts';
import type { TraitBound, Type } from '../../../types/type/index.ts';
import type { Asking } from '../../meets/matching.ts';

/** A condition an argument doesn't meet: what it lacks, and how the condition is worded. */
export interface UnmetCondition {
  readonly argument: Type;
  readonly shortfall: Shortfall;
  readonly asked: (hidden: (bound: TraitBound) => boolean) => string;
}

/**
 * Reports at `site` that `argument` lacks `shortfall` to meet what `asked` words, unless the search
 * judging it reached its depth bound, which is reported instead.
 */
export function reportUnmetCondition(
  site: UseSite,
  { argument, shortfall, asked }: UnmetCondition,
  asking: Asking,
): void {
  if (asking.reportEndless()) {
    return;
  }
  const wording = shortfallWording(site.checker);
  const lacking = shortfallText(shortfall, wording, argument);
  site.report((at) =>
    checkerDiagnostics.unmetCondition(at, lacking, typeText(argument), asked(wording.hidden)),
  );
}

/** How a message words a shortfall: the implicit `DataKind<"simple">` bound hidden. */
export function shortfallWording(checker: CheckerContext): ShortfallWording {
  return {
    hidden: (bound: TraitBound) => isSimpleKindBound(checker, bound),
    rules: checker.typeRules,
  };
}
