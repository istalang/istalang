/**
 * What a browser receives for FormBuilder's supplier form, and how long it takes to redraw after
 * an input changes, compiled to JavaScript (docs/work/done/ir-first/design.md, "Perf gates": no
 * slower than R0's compiled code, docs/work/done/ir-first/measurements.md), measured with `npm run
 * bench` and kept out of `npm run verify`.
 *
 * The form runs as a browser's host runs it (bench-programs.test-kit.ts): a change ends once the
 * form shows its view and waits for the next one. What is timed is the build
 * (built-program.test-kit.ts). What is received is printed beside the timing, the sizes
 * docs/work/bundle-shrink/plan.md's phases report against, and a change's median, which the
 * reporter leaves out.
 */

import { stdout } from 'node:process';
import { test as it } from 'vitest';
import { builtModule } from '../codegen/built-module.ts';
import { encodeDefinition } from '../definition/definition.ts';
import {
  deliveryOf,
  deliveryReport,
  startedForm,
  supplierDemo,
  supplierForm,
} from './bench-programs.test-kit.ts';
import { builtProgram } from './built-program.test-kit.ts';

/** The digits of a millisecond a printed time keeps. */
const millisecondDigits = 3;

// biome-ignore lint/suspicious/useExpect: bench-programs.test.ts holds what the program does.
it('a change of the supplier form, compiled to JavaScript', async ({ bench }) => {
  const definition = supplierDemo();
  const alone = supplierDemo([supplierForm]);
  const delivery = deliveryReport(await deliveryOf(supplierForm, { definition, alone }));
  stdout.write(`What the supplier form delivers:\n${delivery}\n`);
  const change = await startedForm(await builtProgram(builtModule(encodeDefinition(definition))));
  let changes = 0;
  const { latency } = await bench('compiled', async () => {
    changes += 1;
    await change(changes % 2 === 0 ? 'Acme' : 'Bolt');
  }).run({ time: 3000, warmupIterations: 20 });
  stdout.write(`A change's p50: ${latency.p50.toFixed(millisecondDigits)} ms\n`);
});
