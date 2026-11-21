/**
 * Choices made now (proposal 21, Rule 2): a variable settled before its system is, so a call can be
 * chosen or a postponed argument checked by what it is (design.md §4). Each reads the system as it
 * stands and fixes what it settles as an equality its own call requires (`ConstraintSystem.fixAs`),
 * so what is learned later agrees with it or conflicts.
 */

import type { OpenKey, Type } from '../type/index.ts';
import { fixingToward } from './fixing-toward.ts';
import { expectedChoiceOf, type Settling, type SettlingOf, settleOne } from './settle.ts';
import type { ConstraintSystem } from './system.ts';
import {
  defaultsIn,
  fixedSubstitution,
  settledBefore,
  settlingViewOf,
  tentativeSubstitution,
} from './system-reading.ts';
import { mentionedBy } from './variable-bounds.ts';

/** Rule 2 alone for `variable` (settle.ts): what the expected type chooses for it, if anything. */
export function expectedChoiceFor(
  system: ConstraintSystem,
  variable: OpenKey,
  settling: Settling,
): Type | undefined {
  const told = tentativeSubstitution(system.reading, mentionedBy(system.boundsOf(variable)));
  return expectedChoiceOf(variable, told, system.view, settling);
}

/**
 * Settles `variable` now and takes it as found from here on, after what it waits on, in the order
 * settling all of them would (design.md §4, `settledBefore`); each as `settlingOf` says.
 */
export function fixVariable(
  system: ConstraintSystem,
  variable: OpenKey,
  settlingOf: SettlingOf,
  fixing = new Set<OpenKey>(),
): void {
  fixing.add(variable);
  for (const other of settledBefore(variable, system.reading)) {
    if (!fixing.has(other)) {
      fixVariable(system, other, settlingOf, fixing);
    }
  }
  // It reads what is fixed so far, as settling them all reads what it settled before.
  const fixed = fixedSubstitution(system.reading, system.reading.variables());
  const settled = settleOne(variable, fixed, system.view, settlingOf(variable));
  if (settled !== undefined) {
    system.fixAs(variable, settled);
  }
}

/**
 * Fixes what only a default decides of `types` to it (`defaultsIn`): what settling would make of it,
 * nothing else bounding it; whether it fixed any.
 */
export function fixDefaults(
  system: ConstraintSystem,
  types: readonly Type[],
  settlingOf: SettlingOf,
): boolean {
  const fixing = types.flatMap((type) => [...defaultsIn(type, system.reading, settlingOf)]);
  for (const [variable, type] of fixing) {
    system.fixAs(variable, type);
  }
  return fixing.length > 0;
}

/**
 * Fixes what the placeholders `waiting`, open, wait on, by what bounds it that mentions no variable
 * (fixing-toward.ts `fixingToward`); whether anything was.
 */
export function fixToward(
  system: ConstraintSystem,
  waiting: readonly Type[],
  settlingOf: SettlingOf,
): boolean {
  const variables = waiting.flatMap((type) => (type.kind === 'variable' ? [type.variable] : []));
  const view = settlingViewOf(system.reading, new Set());
  const fixing = fixingToward(variables, system.reading, view, settlingOf);
  for (const [variable, type] of fixing) {
    system.fixAs(variable, type);
  }
  return fixing.size > 0;
}
