/**
 * Parsing speed, measured with `npm run bench` and kept out of `npm run verify`: a wall-clock
 * budget asserted in a test fails on any loaded machine, for reasons unrelated to the commit.
 *
 * The input is every module example of the spec that parses clean, repeated to 10k lines. An
 * editor reparses on every keystroke, so a scan and parse of it should stay well under 200 ms. The
 * joined input must parse cleanly too: timing a parse that fails says nothing about the parser.
 * What is timed is the build (`dist/`), the code an editor runs, as edit.bench.ts's.
 */

import { test as it } from 'vitest';
import { built } from '../../../test/built-modules.test-kit.ts';
import { cleanModuleExamples } from './clean-examples.test-kit.ts';

const { createSourceText } = await built<typeof import('../../foundation/text/source-text.ts')>(
  'foundation/text/source-text.js',
);
const { parse, scan } = await built<typeof import('./parse.ts')>('compiler/parser/parse.js');

const unit = cleanModuleExamples.map((example) => example.code).join('\n');
const lineCount = 10_000;
const text = Array.from(
  { length: Math.ceil(lineCount / unit.split('\n').length) },
  () => unit,
).join('\n');
const source = createSourceText('bench.ista', text);

it(`scan and parse ${lineCount} lines`, async ({ bench, expect }) => {
  expect(parse(source, scan(source)).diagnostics).toEqual([]);
  await bench('scan and parse', () => {
    parse(source, scan(source));
  }).run({ time: 2000, iterations: 5, warmupIterations: 1 });
});
