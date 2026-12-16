/**
 * What a program's run calls is what its starts may call (src/definition/analysis/reach/calls.ts):
 * every extern the goldens' run of a program calls, a std native or a host's, is among those its
 * starts may call, as a host approving a start's calls relies on.
 */

import { expect } from 'vitest';
import { calledExterns } from '../../../src/definition/analysis/reach/calls.ts';
import type { ProgramSubject } from '../../golden/subjects.ts';
import { type Check, compiledOf, externsCalledOf, startKeysOf } from '../swept.ts';

async function callsListed(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  const called = await externsCalledOf(subject);
  const callable = calledExterns(compiledOf(subject).definition, startKeysOf(subject));
  expect([...called].filter((key) => !callable.has(key))).toEqual([]);
  return called.size;
}

export const calls: Check = { holds: { stating: callsListed, example: callsListed } };
