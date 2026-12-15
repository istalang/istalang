/**
 * Rounds of building arrays of composites and of ints, taking parts through natives and letting go,
 * compiled to JavaScript: what counting every heap value's holders costs where values are built,
 * shared and released in bulk (proposal 25B, rule 3), measured with `npm run bench` and kept out of
 * `npm run verify`. What is timed is the build (built-program.test-kit.ts); the program is
 * bench-programs.test-kit.ts's.
 */

import { test as it } from 'vitest';
import { builtModule } from '../codegen/build/built-module.ts';
import { holderChurn } from './bench-programs.test-kit.ts';
import { builtProgram } from './built-program.test-kit.ts';

// biome-ignore lint/suspicious/useExpect: bench-programs.slow.test.ts holds what the program does.
it(`rounds of ${holderChurn.items} composites and ints built, sliced and let go`, async ({
  bench,
}) => {
  const built = await builtProgram(builtModule(holderChurn.compiled.definition));
  await bench('compiled', async () => {
    await built.start(holderChurn.start);
  }).run({ time: 3000, warmupIterations: 5 });
});
