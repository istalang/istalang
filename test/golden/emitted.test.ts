/**
 * The JavaScript a fixed program emits, held to the text beside its source (`emitted/<name>.txt`,
 * text so no linter reads it as code): a change to lowering or codegen that should leave a
 * program's code alone, such as a feature only some functions opt into, shows here as a diff.
 * Recorded with vitest's `-u` (test/updating.ts).
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { emitProgram } from '../../src/codegen/emit.ts';
import { definitionOf } from '../main-runs.test-kit.ts';
import { updating } from '../updating.ts';

const fixtures = ['callers'] as const;

it.each(fixtures)('emits %s as recorded', (name) => {
  const source = readFileSync(new URL(`./emitted/${name}.ista`, import.meta.url), 'utf8');
  const emitted = `${emitProgram(definitionOf(source), { naming: 'indexed' }).body}\n`;
  const recorded = new URL(`./emitted/${name}.txt`, import.meta.url);
  if (updating()) {
    writeFileSync(recorded, emitted);
  }
  expect(emitted).toBe(readFileSync(recorded, 'utf8'));
});
