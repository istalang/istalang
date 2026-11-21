/**
 * Choices made now (proposal 21, Rule 2): a system's variables settled before the system is, so a
 * call can be chosen or a postponed argument checked by what it is (design.md §4). Each reads the
 * system as it stands, through its `reading` and settling `view`, and fixes what it settles through
 * `fixAs`, an equality its own call requires, so what is learned later agrees with it or conflicts.
 * The system's own methods are these (index.ts).
 */

import type { NodeOf } from '../../../../syntax/tree/node.ts';
import { substitute } from '../../parts/substitution.ts';
import type { OpenKey, Type } from '../../type/index.ts';
import { fixingToward } from '../fixing-toward.ts';
import {
  expectedChoiceOf,
  type Settling,
  type SettlingOf,
  type SettlingView,
  settleOne,
} from '../settle.ts';
import {
  defaultsIn,
  fixedIn,
  fixedSubstitution,
  openIn,
  type SystemReading,
  settledBefore,
  settlingViewOf,
  tentativeSubstitution,
} from '../system-reading.ts';
import { mentionedBy } from '../variable-bounds.ts';

/** What fixing reads of a system, and how it fixes a variable. */
export interface Fixing {
  readonly reading: SystemReading;
  readonly view: SettlingView;
  readonly fixAs: (variable: OpenKey, type: Type, site?: NodeOf<string>) => void;
}

/** Rule 2 alone for `variable` (settle.ts): what the expected type chooses for it, if anything. */
export function expectedChoiceIn(
  { reading, view }: Fixing,
  variable: OpenKey,
  settling: Settling,
): Type | undefined {
  const told = tentativeSubstitution(reading, mentionedBy(reading.boundsOf(variable)));
  return expectedChoiceOf(variable, told, view, settling);
}

/**
 * Settles `variable` now and fixes it, after what it waits on, in the order settling all of them
 * would (design.md §4, `settledBefore`); each as `settlingOf` says.
 */
export function fixVariable(
  fixing: Fixing,
  variable: OpenKey,
  settlingOf: SettlingOf,
  {
    site,
    fixed = new Set<OpenKey>(),
  }: { readonly site?: NodeOf<string> | undefined; fixed?: Set<OpenKey> } = {},
): void {
  const { reading, view, fixAs } = fixing;
  fixed.add(variable);
  for (const other of settledBefore(variable, reading)) {
    if (!fixed.has(other)) {
      fixVariable(fixing, other, settlingOf, { site, fixed });
    }
  }
  // It reads what is fixed so far, as settling them all reads what it settled before.
  const known = fixedSubstitution(reading, reading.variables());
  const settled = settleOne(variable, known, view, settlingOf(variable));
  if (settled !== undefined) {
    fixAs(variable, settled, site);
  }
}

/**
 * Fixes what only a default decides of `types` to it (`defaultsIn`): what settling would make of it,
 * nothing else bounding it; whether it fixed any.
 */
export function fixDefaultsIn(
  { reading, fixAs }: Fixing,
  types: readonly Type[],
  settlingOf: SettlingOf,
): boolean {
  const fixing = types.flatMap((type) => [...defaultsIn(type, reading, settlingOf)]);
  for (const [variable, type] of fixing) {
    fixAs(variable, type);
  }
  return fixing.length > 0;
}

/**
 * Fixes what the placeholders `waiting`, open, wait on, by what bounds it that mentions no variable
 * (fixing-toward.ts `fixingToward`); whether anything was.
 */
export function fixTowardIn(
  { reading, fixAs }: Fixing,
  waiting: readonly Type[],
  settlingOf: SettlingOf,
): boolean {
  const variables = waiting.flatMap((type) => (type.kind === 'variable' ? [type.variable] : []));
  const view = settlingViewOf(reading, new Set());
  const fixing = fixingToward(variables, reading, view, settlingOf);
  for (const [variable, type] of fixing) {
    fixAs(variable, type);
  }
  return fixing.size > 0;
}

/**
 * `type`, open, with what is fixed in place, and for the rest the expected type's choice where
 * settling's rule 2 would take it (settle.ts), else the variable itself.
 */
export function guidedThrough(fixing: Fixing, type: Type, settlingOf: SettlingOf): Type {
  const { reading } = fixing;
  const fixed = fixedIn(type, reading);
  const guide = new Map<OpenKey, Type>();
  for (const variable of openIn(fixed, reading)) {
    const choice = expectedChoiceIn(fixing, variable, settlingOf(variable));
    if (choice !== undefined) {
      guide.set(variable, choice);
    }
  }
  return guide.size === 0 ? fixed : substitute(fixed, guide, reading.fitting);
}
