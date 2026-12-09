/**
 * Each program a live benchmark times does what its benchmark takes it to, run once as the
 * benchmark runs it (bench-programs.test-kit.ts): timing a program that fails says nothing.
 */

import { expect, it } from 'vitest';
import { slowTestTimeout } from '../../test/timeouts.ts';
import { reachedFromStarts } from '../definition/reached.test-kit.ts';
import {
  deliveryOf,
  intLoop,
  mixByHand,
  startedForm,
  supplierDemo,
  supplierForm,
} from './bench-programs.test-kit.ts';
import { builtProgram } from './built-program.test-kit.ts';

it('the Int loop finishes with what the loop by hand gives', async () => {
  const built = await builtProgram(intLoop.compiled);
  expect(await built.start(intLoop.start)).toMatchObject({
    kind: 'finished',
    text: String(mixByHand(BigInt(intLoop.iterations))),
  });
});

it('the supplier form shows its view again after a change', {
  timeout: slowTestTimeout,
}, async () => {
  const change = await startedForm(await builtProgram(supplierDemo()));
  await expect(change('Bolt')).resolves.toBeUndefined();
});

it('the supplier form delivers some of the entries every start together reaches', {
  timeout: slowTestTimeout,
}, async () => {
  const encoded = supplierDemo();
  const { functions, starts } = encoded.definition;
  const everyStart = reachedFromStarts(
    encoded.definition,
    starts.map(({ key }) => key),
  ).functions;
  const { entries, generics } = await deliveryOf(encoded, supplierForm);
  expect(everyStart.size).toBe(functions.length);
  expect(entries.reached).toBeLessThan(everyStart.size);
  expect(generics.reduce((sum, each) => sum + each.entries, 0)).toBeLessThan(entries.code);
});
