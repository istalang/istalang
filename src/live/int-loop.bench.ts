/**
 * An `Int` loop compiled to JavaScript against the same loop written by hand over bigint, the gate
 * on primitive operations (docs/work/done/ir-first/design.md, "Perf gates": within 2×), measured with
 * `npm run bench` and kept out of `npm run verify`. What is timed is the build
 * (built-program.test-kit.ts); the program is bench-programs.test-kit.ts's.
 */

import { test as it } from 'vitest';
import { builtModule } from '../codegen/build/built-module.ts';
import { intLoop, mixByHand } from './bench-programs.test-kit.ts';
import { builtProgram } from './built-program.test-kit.ts';

// biome-ignore lint/suspicious/useExpect: bench-programs.slow.test.ts holds what the program does.
it(`an Int loop of ${intLoop.iterations} iterations`, async ({ bench }) => {
  const built = await builtProgram(builtModule(intLoop.compiled.definition));
  await bench('compiled', async () => {
    await built.start(intLoop.start);
  }).run({ time: 3000, warmupIterations: 10 });
  await bench('by hand', () => {
    mixByHand(BigInt(intLoop.iterations));
  }).run({ time: 3000, warmupIterations: 10 });
});
