/**
 * `fast-check` as every test imports it (test/random-runs.ts): `assert` makes the run's share of a
 * property's cases, beside every example it gives. A replay is whole, a failure's `path` naming a
 * case by its place among them, and so is a property of a fixed `seed` (random-runs.ts).
 */

import fc from 'fast-check';
import { runsOf } from './random-runs.ts';

/** What `fc.assert` runs of a property giving no `numRuns`. */
const defaultRuns = 100;

// `fc.assert` answers a promise for an async property alone, which only its overloads say.
const assert = (<Ts>(
  property: Parameters<typeof fc.assert<Ts>>[0],
  parameters: fc.Parameters<Ts> = {},
) => {
  const { numRuns = defaultRuns, path, seed, examples = [] } = parameters;
  const isWhole = path !== undefined || seed !== undefined;
  // fast-check counts the examples among the runs.
  const share = Math.min(numRuns, Math.max(runsOf(numRuns), examples.length + 1));
  return fc.assert(property, {
    ...parameters,
    numRuns: isWhole ? numRuns : share,
  });
}) as typeof fc.assert;

export default { ...fc, assert };
