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
 * The most reached code entries each declaration has, as P2d leaves them (`npm run bench`): its
 * `T?` and literal unions taken as `String` fold whatever members `T` has, and a field loop over a
 * parameter runs at run time, so its instances fold whatever fields their struct has.
 */
const ceilings = {
  '/pkg/form-builder/forms/views.build': 22,
  '/pkg/form-builder/forms/model.List.make': 7,
  '/pkg/form-builder/forms/model.read': 24,
  '/pkg/form-builder/forms/model.Group.make': 9,
  '/pkg/form-builder/forms/model.seen': 11,
  '/pkg/form-builder/forms/model.setJson': 6,
  '/std/prelude._cursor': 7,
  '/std/json.toJson': 10,
} as const;

/**
 * The reached total of code entries P2d leaves, plus one the form-renderer move added: union
 * members order by type name, so the form's new module paths sort differently against `None` and
 * one `T?` no longer folds with the rest (`/std/json.Optional.fromJson`), with folding unchanged.
 */
const codeCeiling = 710;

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

it('the supplier form reaches one entry for each extern: a generic extern folds whatever its types', {
  timeout: slowTestTimeout,
}, () => {
  const definition = supplierDemo();
  const keys = [...reachedFromStarts(definition, [supplierForm]).functions].flatMap((index) => {
    const entry = definition.functions[index];
    return entry?.kind === 'extern' ? [entry.key] : [];
  });
  expect(keys.filter((key, at) => keys.indexOf(key) !== at)).toEqual([]);
});
