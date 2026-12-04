/**
 * How one `meets` question (./index.ts) asks what the condition model can't judge alone: whether a
 * type meets a trait, which goals are active on the search stack, and whether a search ran into its
 * depth bound. The asker gives it (resolution/conformance/conformance.ts `silentAsking`), so the
 * judge sits beneath conformance without a cycle.
 */

import type { CheckerContext } from '../../../../contexts/context.ts';
import type { Shape, Shortfall } from '../../../type/conditions.ts';
import type { TraitBound, Type } from '../../../type/index.ts';

/** How a question meets traits and enters goals (the banner). */
export interface Asking {
  readonly checker: CheckerContext;
  /** Whether `type` meets the trait `constraint` names. */
  readonly trait: (type: Type, constraint: TraitBound) => boolean;
  /**
   * Runs `step`, what `type` lacks to meet `constraint` through its parts, with that goal marked
   * active; nothing lacking when it is reached again while still active.
   */
  readonly enter: (
    type: Type,
    constraint: TraitBound,
    step: () => string | undefined,
  ) => string | undefined;
  /** `enter` for what `type` lacks to meet `shape`. */
  readonly enterShape: (
    type: Type,
    shape: Shape,
    step: () => Shortfall | undefined,
  ) => Shortfall | undefined;
  /**
   * Whether a trait search reached the depth bound (5114), reporting it at the root use site when
   * so.
   */
  readonly reportEndless: () => boolean;
}
