/**
 * The JavaScript a fixed program emits for its own functions, held to the text beside its source
 * (`emitted/<name>.txt`, text so no linter reads it as code): a change to lowering or codegen that
 * should leave a program's code alone, such as a feature only some functions opt into, shows here
 * as a diff. Recorded with vitest's `-u` (test/updating.ts).
 *
 * Only the program's own functions are held, each by its entry's name, in name order, with every
 * function and constant it names spelled by its name or value rather than its number: numbers
 * follow every function the program reaches, the std's among them, so a std function added or
 * removed would renumber, and so rewrite, every line.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { emittedFunction } from '../../src/codegen/emit.ts';
import type { Definition } from '../../src/definition/tables/index.ts';
import { definitionOf } from '../main-runs.test-kit.ts';
import { updating } from '../updating.ts';

const fixtures = ['callers'] as const;

/** The program's own module's prefix in an entry's name. */
const own = '/pkg/main.';

/** `definition`'s own functions' code, each named and numbered by name (the banner). */
function ownCode(definition: Definition): string {
  const { functions, constants } = definition;
  const named = (text: string) =>
    text
      .replaceAll(/\b[fx](?<index>\d+)\b/gu, (...match) => `«${functions[indexOf(match)]?.name}»`)
      .replaceAll(
        /\bk(?<index>\d+)\b/gu,
        (...match) => `«${JSON.stringify(constants[indexOf(match)])}»`,
      )
      .replaceAll(
        /\b(?<call>start|closure)\((?<index>\d+),/gu,
        (...match) => `${groupsOf(match).call}(«${functions[indexOf(match)]?.name}»,`,
      )
      // A dictionary's instance, numbered among every instance the program makes.
      .replaceAll(/\bI\[\d+\]/gu, 'I[…]');
  return [...functions.entries()]
    .filter(([, entry]) => entry.kind === 'code' && entry.name.startsWith(own))
    .map(([index, entry]) => {
      const lines = emittedFunction(definition, index, 'indexed')?.lines ?? [];
      return [`// ${entry.name}`, ...lines.map(named)].join('\n');
    })
    .toSorted((first, second) => first.localeCompare(second))
    .join('\n\n');
}

/** A replacer's named groups, the last of its arguments. */
function groupsOf(match: readonly unknown[]): { readonly index?: string; readonly call?: string } {
  return match.at(-1) as { readonly index?: string; readonly call?: string };
}

/** The number a match's `index` group holds. */
function indexOf(match: readonly unknown[]): number {
  return Number(groupsOf(match).index);
}

it.each(fixtures)('emits %s as recorded', (name) => {
  const source = readFileSync(new URL(`./emitted/${name}.ista`, import.meta.url), 'utf8');
  const emitted = `${ownCode(definitionOf(source))}\n`;
  const recorded = new URL(`./emitted/${name}.txt`, import.meta.url);
  if (updating()) {
    writeFileSync(recorded, emitted);
  }
  expect(emitted).toBe(readFileSync(recorded, 'utf8'));
});
