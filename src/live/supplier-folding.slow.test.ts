/**
 * What folding leaves of FormBuilder's supplier form (docs/work/bundle-shrink/plan.md § P2b): the
 * entries of the generic declarations the form reaches, which a fold that stops short of a closure
 * made from a slot or of a `variantField` leaves in the dozens. A ceiling per declaration is the
 * regression net for every later phase: a change that splits what folded fails here, naming the
 * declaration. A later phase lowers a ceiling; one that raises it says why below.
 */

import { expect, it } from 'vitest';
import { longTestTimeout } from '../../test/timeouts.ts';
import { reachedFromStarts } from '../definition/analysis/reached.test-kit.ts';
import { supplierDemo, supplierForm } from './bench-programs.test-kit.ts';

/**
 * The most reached code entries each declaration has, as P2d leaves them (`npm run bench`): its
 * `T?` and literal unions taken as `String` fold whatever members `T` has, and a field loop over a
 * parameter runs at run time, so its instances fold whatever fields their struct has.
 *
 * hosted-apps P5 split FormBuilder's views and model by construct, so P2d's `views.build` (22) is
 * now three declarations (9 + 8 + 6) and `model.read` (24) two (22 + 3): each one entry more, for
 * the supplier's `notes`, whose conditional `required` makes it an optional `Field<String?>`, a
 * value type of its own. `model.seen` (11) is 9 + 2 and `model.setJson` falls from 6 to 2, a
 * `T?` parse folding whatever `T`.
 *
 * inferred-contexts P6 moved FormBuilder onto /std/reactives, whose reads take the reactive
 * context as a parameter: `model.read` and `model.seen` each gain one type-erased instance (22 →
 * 23, 9 → 10), the context-taking split of one that folded.
 */
const ceilings = {
  '/pkg/form-builder/forms/views.build': 9,
  '/pkg/form-builder/forms/repeat-views.build': 8,
  '/pkg/form-builder/forms/variant-views.build': 6,
  '/pkg/form-builder/forms/list.List.make': 7,
  '/pkg/form-builder/forms/model.read': 23,
  '/pkg/form-builder/forms/list.read': 3,
  '/pkg/form-builder/forms/model.Group.make': 9,
  '/pkg/form-builder/forms/model.seen': 10,
  '/pkg/form-builder/forms/list.seen': 2,
  '/pkg/form-builder/forms/model.setJson': 2,
  '/std/prelude._cursor': 7,
  '/std/json.toJson': 10,
} as const;

/**
 * The reached total of code entries P2d leaves, plus one: the encoder of the field's value kind
 * (`/std/json._toJson<tree.ValueKind>`), a type the shown tree gained, which crosses to the host as
 * each of the tree's enums does, with an encoder of its own.
 */
const codeCeiling = 710;

it('the supplier form reaches no more entries of a declaration than folding leaves', {
  timeout: longTestTimeout,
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
  timeout: longTestTimeout,
}, () => {
  const definition = supplierDemo();
  const keys = [...reachedFromStarts(definition, [supplierForm]).functions].flatMap((index) => {
    const entry = definition.functions[index];
    return entry?.kind === 'extern' ? [entry.key] : [];
  });
  expect(keys.filter((key, at) => keys.indexOf(key) !== at)).toEqual([]);
});
