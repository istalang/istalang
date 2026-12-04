/**
 * A condition a type argument doesn't meet, reported where it is instantiated: the judgment is the
 * condition model's (`meets`), the words `shortfallText`'s, with the implicit `DataKind<"simple">`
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
import type { Shape, Shortfall } from '../../../types/type/conditions.ts';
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
  if (shortfall !== undefined) {
    const asked = (hidden: (bound: TraitBound) => boolean) => shapeText(shape, hidden);
    reportUnmetCondition(site, { argument, shortfall, asked }, asking);
  }
  return shortfall === undefined;
}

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
  const { checker } = site;
  const hidden = (bound: TraitBound) => isSimpleKindBound(checker, bound);
  const lacking = shortfallText(shortfall, { hidden, rules: checker.typeRules });
  site.report((at) =>
    checkerDiagnostics.unmetCondition(at, lacking, typeText(argument), asked(hidden)),
  );
}
