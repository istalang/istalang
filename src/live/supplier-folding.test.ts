/**
 * What folding leaves of FormBuilder's supplier form (docs/work/bundle-shrink/plan.md § P2b): the
 * entries of the generic declarations the form reaches, which a fold that stops short of a closure
 * made from a slot or of a `variantField` leaves in the dozens. A ceiling per declaration is the
 * regression net for every later phase: a change that splits what folded fails here, naming the
 * declaration. A later phase lowers a ceiling; none raises one.
 */

import { expect, it } from 'vitest';
import { slowTestTimeout } from '../../test/timeouts.ts';
import { reachedFromStarts } from '../definition/reached.test-kit.ts';
import { supplierDemo, supplierForm } from './bench-programs.test-kit.ts';

/**
 * The most reached code entries each declaration has, as P2c leaves them (`npm run bench`): its
 * `T?` and literal unions taken as `String` fold whatever members `T` has.
 */
const ceilings = {
  '/pkg/forms/views.build': 23,
  '/pkg/forms/model.List.make': 7,
  '/pkg/forms/model.read': 27,
  '/pkg/forms/model.seen': 18,
  '/pkg/forms/model.setJson': 6,
  '/std/prelude._cursor': 7,
  '/std/json.toJson': 10,
} as const;

/** The reached total of code entries P2c leaves. */
const codeCeiling = 735;

it('the supplier form reaches no more entries of a declaration than folding leaves', {
  timeout: slowTestTimeout,
}, () => {
  const definition = supplierDemo();
  const reached = [...reachedFromStarts(definition, [supplierForm]).functions].flatMap((index) => {
    const entry = definition.functions[index];
    return entry?.kind === 'code' ? [entry.name ?? ''] : [];
  });
  const over = Object.entries(ceilings).flatMap(([declaration, ceiling]) => {
    const count = reached.filter((name) => name.startsWith(`${declaration}<`)).length;
    return count > ceiling || count === 0
      ? [`${declaration}: ${count} entries, at most ${ceiling}`]
      : [];
  });
  expect(over).toEqual([]);
  expect(reached.length).toBeLessThanOrEqual(codeCeiling);
});
