/**
 * Each program a live benchmark times does what its benchmark takes it to, run once as the
 * benchmark runs it (bench-programs.test-kit.ts): timing a program that fails says nothing.
 */

import { expect, it } from 'vitest';
import { slowTestTimeout } from '../../test/timeouts.ts';
import { builtModule, releaseModule } from '../codegen/built-module.ts';
import { encodeDefinition } from '../definition/definition.ts';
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
  const built = await builtProgram(builtModule(intLoop.compiled));
  expect(await built.start(intLoop.start)).toMatchObject({
    kind: 'finished',
    text: String(mixByHand(BigInt(intLoop.iterations))),
  });
});

/** The supplier demo built for the form alone, named as a person names it. */
const formAlone = () => supplierDemo(['supplierForm']);

it('the supplier form shows the same view after a change, built for release alone', {
  timeout: slowTestTimeout,
}, async () => {
  const debug = await startedForm(
    await builtProgram(builtModule(encodeDefinition(supplierDemo()))),
  );
  const release = await startedForm(await builtProgram(releaseModule(formAlone())));
  const view = await debug('Bolt');
  expect(view).toBeDefined();
  expect(await release('Bolt')).toEqual(view);
});

it('the supplier form built alone has its start alone and only what it reaches', {
  timeout: slowTestTimeout,
}, () => {
  const alone = formAlone();
  expect(alone.starts.map(({ key }) => key)).toEqual([supplierForm]);
  expect(reachedFromStarts(alone, [supplierForm]).functions.size).toBe(alone.functions.length);
});

it('the supplier form delivers some of the entries every start together reaches', {
  timeout: slowTestTimeout,
}, async () => {
  const definition = supplierDemo();
  const { functions, starts } = definition;
  const everyStart = reachedFromStarts(
    definition,
    starts.map(({ key }) => key),
  ).functions;
  const { entries, generics, built, release } = await deliveryOf(supplierForm, {
    definition,
    alone: formAlone(),
  });
  expect(everyStart.size).toBe(functions.length);
  expect(entries.reached).toBeLessThan(everyStart.size);
  expect(generics.reduce((sum, each) => sum + each.entries, 0)).toBeLessThan(entries.code);
  expect(release.brotli).toBeLessThan(built.brotli);
});
