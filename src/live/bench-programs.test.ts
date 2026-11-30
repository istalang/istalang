/**
 * Each program a live benchmark times does what its benchmark takes it to, run once as the
 * benchmark runs it (bench-programs.test-kit.ts): timing a program that fails says nothing.
 */

import { expect, it } from 'vitest';
import { slowTestTimeout } from '../../test/timeouts.ts';
import { intLoop, mixByHand, startedForm, supplierDemo } from './bench-programs.test-kit.ts';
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
