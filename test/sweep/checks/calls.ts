/**
 * What a program's run calls is what its starts may call (src/definition/analysis/calls.ts): every
 * extern a run of a program calls, a std native or a host's, is among those its start may call, as
 * a host approving a start's calls relies on. The run is the goldens' own way, its calls noted.
 */

import { expect } from 'vitest';
import { calledFromStarts } from '../../../src/definition/analysis/calls.ts';
import type { ProgramSubject } from '../../golden/subjects.ts';
import { type Check, compiledOf, observedWith } from '../swept.ts';

async function callsListed(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  const invoked = new Set<string>();
  await observedWith(subject, { observing: { invoked } });
  const { definition, start } = compiledOf(subject);
  const keys = start.key === undefined ? definition.starts.map(({ key }) => key) : [start.key];
  const callable = new Set(
    [...calledFromStarts(definition, keys)].flatMap((index) => {
      const entry = definition.functions[index];
      return entry?.kind === 'extern' ? [entry.key] : [];
    }),
  );
  expect([...invoked].filter((key) => !callable.has(key))).toEqual([]);
  return invoked.size;
}

export const calls: Check = { holds: { stating: callsListed, example: callsListed } };
