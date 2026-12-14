/**
 * The choices a block's last line makes among where it goes (./index.ts): a `switch`'s cases, and
 * the two-way choices a `branch` or a `switch` of one position against the rest are, which print
 * alike; and how a case is left.
 */

import type { Instruction } from '../../../definition/instructions/instruction.ts';

/** A `switch`'s positions going to one target, which `default` takes where it is `otherwise`'s. */
export interface SwitchCase {
  readonly positions: readonly number[];
  readonly target: number;
}

/** A `switch`'s cases: its positions grouped by target, those going where `otherwise` goes left to `default`. */
export function casesOf(
  targets: readonly number[],
  otherwise: number | undefined,
): readonly SwitchCase[] {
  const cases = new Map<number, number[]>();
  targets.forEach((target, position) => {
    if (target !== otherwise) {
      cases.set(target, [...(cases.get(target) ?? []), position]);
    }
  });
  return [...cases].map(([target, positions]) => ({ positions, target }));
}

/** The labels of a `switch` case for `positions`. */
export function caseLabels(positions: readonly number[]): string {
  return positions.map((position) => `case ${position}:`).join(' ');
}

/**
 * A two-way choice: a `branch`, or a `switch` sending one position one way and every other the
 * `otherwise` way, which prints as the `branch` on that position would.
 */
export function twoWayOf(
  last: Instruction,
): { readonly whenTrue: number; readonly whenFalse: number } | undefined {
  if (last.kind === 'branch') {
    return last;
  }
  return last.kind === 'switch' ? twoWayOfSwitch(last.targets, last.otherwise) : undefined;
}

/** A `switch` over `targets` and `otherwise` as a choice of one position against the rest, if it is one. */
export function twoWayOfSwitch(
  targets: readonly number[],
  otherwise: number | undefined,
):
  | { readonly position: number; readonly whenTrue: number; readonly whenFalse: number }
  | undefined {
  const [only, ...others] = casesOf(targets, otherwise);
  const [position, ...positions] = only?.positions ?? [];
  return otherwise !== undefined &&
    only !== undefined &&
    others.length === 0 &&
    position !== undefined &&
    positions.length === 0
    ? { position, whenTrue: only.target, whenFalse: otherwise }
    : undefined;
}

/**
 * How a `switch` case is left for `target`: finishing a case falls into the next, so leaving one
 * for where the `switch` goes on (`goesOn`) is a `break`, and for anywhere else `away`'s edge.
 */
export function caseLeaving(
  goesOn: number | undefined,
  away: (target: number) => string,
): (target: number) => string {
  return (target) => (target === goesOn ? 'break;' : away(target));
}
