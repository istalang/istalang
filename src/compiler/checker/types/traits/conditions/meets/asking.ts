/**
 * How one `meets` question (./index.ts) asks what the condition model can't judge alone: the
 * search's `GoalAsking` (contexts/goals.ts), which the asker gives
 * (resolution/conformance/conformance.ts `silentAsking`, or the root goals' own), so the judge sits
 * beneath conformance without a cycle, with the checker it judges in.
 */

import type { CheckerContext } from '../../../../contexts/context.ts';
import type { GoalAsking } from '../../../../contexts/goals.ts';

/** How a question meets traits and enters goals, in its checker (the banner). */
export interface Asking extends GoalAsking {
  readonly checker: CheckerContext;
}
