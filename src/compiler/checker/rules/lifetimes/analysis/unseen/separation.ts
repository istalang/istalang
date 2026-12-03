/**
 * Lazy separation (design.md §5.5): an unknown call relies on the inputs it isn't given sharing
 * nothing with those it is (index.ts), and a function's callers are required to see to that
 * only where its findings rely on it. Whether they do is answered by analysing the body again
 * without relying on it, as a closure's body is: where that finds nothing more, its findings hold
 * whatever the callers give, and they stand instead.
 *
 * - **The answer is the whole body's:** one finding relying on one separation requires them all.
 *   Telling which separation a later fact relies on would need every reader of the state to say so,
 *   each one a place an unsound acceptance could hide; comparing two analyses needs none.
 * - **Findings compare as callers and diagnostics see them:** violations by site, kind and holder
 *   type; summaries alike, their effects composed as a caller applying them composes them
 *   (`composedEffects`), which the analysis relating more at once lists already.
 */

import type { Type } from '../../../../types/type/index.ts';
import type { Violation } from '../../findings/finding.ts';
import { composedEffects } from '../../summaries/composition.ts';
import { type Summary, sameSummary, summaryOf } from '../../summaries/summary.ts';
import type { Requirement } from '../../summaries/summary-items.ts';

/** What an analysis finds: what its callers apply, and what it reports. */
interface Findings {
  readonly summary: Summary;
  readonly violations: readonly Violation[];
}

/** An analysis relying on separation: its findings, and the separations they relied on. */
export interface Separated<Found extends Findings> {
  readonly found: Found;
  readonly separations: readonly Requirement[];
}

/**
 * The findings of a body analysed relying on separation (`separated`): `joined`'s, analysed
 * without relying on it, where they are no more; else `separated`'s, requiring its separations.
 */
export function lazilySeparated<Found extends Findings>(
  separated: Separated<Found>,
  joined: () => Found,
  keyOf: (type: Type) => string,
): Found {
  if (separated.separations.length === 0) {
    return separated.found;
  }
  const alone = joined();
  return sameFindings(alone, separated.found, keyOf) ? alone : requiringSeparations(separated);
}

/** `separated`'s findings, its callers required to see to its separations. */
export function requiringSeparations<Found extends Findings>({
  found,
  separations,
}: Separated<Found>): Found {
  const { summary } = found;
  return {
    ...found,
    summary: summaryOf({ ...summary, requirements: [...summary.requirements, ...separations] }),
  };
}

function sameFindings(first: Findings, second: Findings, keyOf: (type: Type) => string): boolean {
  const reported = ({ violations }: Findings) => {
    const bySite = new Map<Violation['site'], Set<string>>();
    for (const { kind, site, holderType } of violations) {
      bySite.set(site, (bySite.get(site) ?? new Set()).add(`${kind} ${keyOf(holderType)}`));
    }
    return bySite;
  };
  const firstReported = reported(first);
  const secondReported = reported(second);
  return (
    firstReported.size === secondReported.size &&
    [...firstReported].every(([site, found]) => sameStrings(found, secondReported.get(site))) &&
    sameSummary(composedEffects(first.summary), composedEffects(second.summary))
  );
}

function sameStrings(first: ReadonlySet<string>, second: ReadonlySet<string> | undefined): boolean {
  return (
    second !== undefined &&
    first.size === second.size &&
    [...first].every((each) => second.has(each))
  );
}
