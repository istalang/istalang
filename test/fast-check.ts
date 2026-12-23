/**
 * `fast-check` as every test imports it (test/random-runs.ts): `assert` makes the run's share of a
 * property's cases. A replay is whole: a failure's `path` names a case by its place among them.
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
  const { numRuns = defaultRuns, path } = parameters;
  return fc.assert(property, {
    ...parameters,
    numRuns: path === undefined ? runsOf(numRuns) : numRuns,
  });
}) as typeof fc.assert;

export default { ...fc, assert };
