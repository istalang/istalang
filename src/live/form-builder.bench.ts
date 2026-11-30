/**
 * How long FormBuilder's supplier form takes to redraw after an input changes, compiled to
 * JavaScript (docs/work/done/ir-first/design.md, "Perf gates": no slower than R0's compiled code,
 * docs/work/done/ir-first/measurements.md), measured with `npm run bench` and kept out of
 * `npm run verify`.
 *
 * The form runs as a browser's host runs it (bench-programs.test-kit.ts): a change ends once the
 * form shows its view and waits for the next one. What is timed is the build
 * (built-program.test-kit.ts).
 */

import { test as it } from 'vitest';
import { startedForm, supplierDemo } from './bench-programs.test-kit.ts';
import { builtProgram } from './built-program.test-kit.ts';

// biome-ignore lint/suspicious/useExpect: a benchmark times; bench-programs.test.ts holds what the program does.
it('a change of the supplier form, compiled to JavaScript', async ({ bench }) => {
  const change = await startedForm(await builtProgram(supplierDemo));
  let changes = 0;
  await bench('compiled', async () => {
    changes += 1;
    await change(changes % 2 === 0 ? 'Acme' : 'Bolt');
  }).run({ time: 3000, warmupIterations: 20 });
});
