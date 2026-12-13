/**
 * Whether two places overlap (§4.5, §7.3; proposal 25B, rule 7), the one predicate over a place's
 * root and steps. Each producer of places has one converter to that path: an assignment's
 * targets, off the syntax (constructs/statements/distinct-places.ts), and a flow's places
 * (rules/flow/place-paths.ts), which the lend rule and the copies a `clone` asks for read.
 *
 * - **A place is a root and steps** (`OverlapPath`): a field or tuple element by name, an element
 *   whose key is known only when running, or the value behind a handle. A step that is the same
 *   storage seen otherwise (a union's member, an optional's value, a downcast) is no step.
 * - **By path:** two places on one root overlap when one path is a prefix of the other, surely
 *   (`must`) while every step is named alike, maybe (`may`) once an element stands on either side.
 *   What lies behind a handle is the handle's state, not its holder's storage, so a place and one
 *   reaching past a handle beneath it don't overlap (`x` and `x->a`).
 * - **Through handles:** two places reaching through handles that `mayAlias` says may be one overlap
 *   maybe, by the paths after those handles. Handles known apart (`handlesApart`) leave paths
 *   alone to decide.
 * - **A key** names a field when its type is one string literal, and is an element otherwise
 *   (`keyStepOf`), whichever producer reads it.
 */

import type { Type } from '../../types/type/index.ts';

/** A step of a place's path, as overlap reads it (the banner). */
export type OverlapStep =
  | { readonly kind: 'named'; readonly name: string }
  | { readonly kind: 'element' }
  | { readonly kind: 'behind' };

/** A place as overlap reads it: what it is rooted at, and its steps. */
export interface OverlapPath<Root> {
  readonly root: Root;
  readonly steps: readonly OverlapStep[];
}

/** How two places overlap: not at all, maybe, or surely (the banner). */
export type Overlap = 'none' | 'may' | 'must';

/** The handle a place reaches through at its `behind` step `at`. */
interface HandleAt<Root> {
  readonly place: OverlapPath<Root>;
  readonly at: number;
}

/** Whether two handles places reach through may be one handle. */
export type MayAlias<Root> = (first: HandleAt<Root>, second: HandleAt<Root>) => boolean;

/** Handles never one: two places overlap by their paths alone. */
export const handlesApart = (): boolean => false;

/** The step a key of a field read takes: its field, where one string names it (the banner). */
export function keyStepOf(key: Type | undefined): OverlapStep {
  return key?.kind === 'literal' && typeof key.value === 'string'
    ? { kind: 'named', name: key.value }
    : { kind: 'element' };
}

/** How `first` and `second` overlap (the banner). */
export function overlaps<Root>(
  first: OverlapPath<Root>,
  second: OverlapPath<Root>,
  mayAlias: MayAlias<Root>,
): Overlap {
  let overlap = first.root === second.root ? pathOverlap(first.steps, second.steps) : 'none';
  for (const at of handleSteps(first)) {
    for (const otherAt of handleSteps(second)) {
      if (
        overlap === 'none' &&
        mayAlias({ place: first, at }, { place: second, at: otherAt }) &&
        pathOverlap(first.steps.slice(at + 1), second.steps.slice(otherAt + 1)) !== 'none'
      ) {
        overlap = 'may';
      }
    }
  }
  return overlap;
}

/** The positions of `place`'s `behind` steps. */
function handleSteps<Root>(place: OverlapPath<Root>): readonly number[] {
  return place.steps.flatMap((step, at) => (step.kind === 'behind' ? [at] : []));
}

/** How two paths from one root overlap (the banner). */
function pathOverlap(first: readonly OverlapStep[], second: readonly OverlapStep[]): Overlap {
  const shared = Math.min(first.length, second.length);
  let sure = true;
  for (let index = 0; index < shared; index += 1) {
    const step = first[index] as OverlapStep;
    const other = second[index] as OverlapStep;
    if (step.kind === 'named' && other.kind === 'named') {
      if (step.name !== other.name) {
        return 'none';
      }
    } else if (step.kind !== 'behind' || other.kind !== 'behind') {
      sure = false;
    }
  }
  const rest = (first.length > shared ? first : second).slice(shared);
  if (rest.some((step) => step.kind === 'behind')) {
    return 'none';
  }
  return sure ? 'must' : 'may';
}
