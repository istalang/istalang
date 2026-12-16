/**
 * Two ways to one Definition: a check that the Definition another way makes of each program (a
 * twin compile, a lowering again) encodes as the program's compile does, by hash, so the check
 * reads no layout; a failure names its file (../swept.ts `heldNamingItsFile`).
 */

import { expect } from 'vitest';
import type { Definition } from '../../../src/definition/tables/index.ts';
import { encodedDefinitionOf } from '../../golden/pipeline/index.ts';
import type { ProgramSubject } from '../../golden/subjects.ts';
import { type Check, encodedOf, heldNamingItsFile } from '../swept.ts';

/** A check that the Definition `twin` makes of each program encodes as its compile's does. */
export function writtenAlikeCheck(twin: (subject: ProgramSubject) => Definition): Check {
  const alike = (_: undefined, { subject }: { readonly subject: ProgramSubject }) =>
    heldNamingItsFile(subject, (each) => {
      expect(encodedDefinitionOf(twin(each)).hash).toBe(encodedOf(each).hash);
      return 1;
    });
  return { holds: { stating: alike, example: alike } };
}
