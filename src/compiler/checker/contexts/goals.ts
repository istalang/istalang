/** Conformance’s root goals: what the program’s checker asks a type to meet. */

import type { Witness } from '../surface/calls/resolved-call.ts';
import type { Condition, Shape, Shortfall } from '../types/type/conditions.ts';
import type { TraitBound, Type } from '../types/type/index.ts';
import type { UseSite } from './use-site.ts';

/** A trait goal asked at the root of a witness search: `type` meeting `constraint`. */
export interface TraitGoal {
  readonly type: Type;
  readonly constraint: TraitBound;
  /** Whether only calls on the type's values need it: a union's, through its members (§8.2). */
  readonly onValues: boolean;
}

/**
 * Goals asked at the root of a witness search (resolution/conformance/conformance.ts): a trait goal
 * is searched once per program, since meeting is the same wherever it is asked (§8.2;
 * resolution/conformance/witnesses/root-goals.ts). A condition is judged afresh per ask by `meets`,
 * its traits through those kept goals; through `meets` and `asking`, a layer beneath conformance
 * reaches that judge.
 */
export interface RootGoals {
  /** The witness of every function `goal`'s trait requires; undefined after reporting why not. */
  readonly witnesses: (site: UseSite, goal: TraitGoal) => readonly Witness[] | undefined;
  /** Whether `subject` meets `condition`, judged at `site` as a probe does, reporting nothing. */
  readonly meets: (site: UseSite, subject: Type, condition: Condition) => boolean;
  /** How `meets` asks at `site`: traits as the kept goals, active goals in a search of its own. */
  readonly asking: (site: UseSite) => GoalAsking;
}

/**
 * How a search asks what the condition model can't judge alone (resolution/meets/):
 * whether a type meets a trait, which goals are active on its stack, and whether it ran into its
 * depth bound.
 */
export interface GoalAsking {
  /** The witnesses of `type` meeting the trait `constraint` names; undefined where it doesn't. */
  readonly trait: (type: Type, constraint: TraitBound) => readonly Witness[] | undefined;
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
  /** Whether a trait search reached the depth bound (5114), reporting it at the root use site when so. */
  readonly reportEndless: () => boolean;
}
