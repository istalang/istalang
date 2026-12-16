/**
 * A Definition never shows the numbers types are keyed by, which depend on what was numbered first
 * in the process: a program compiles alike however its identities were numbered before it
 * compiled, here its twin with them numbered last first (`numberBackwards`), the one compile of a
 * program the sweep makes twice, on purpose.
 */

import { expect } from 'vitest';
import { numberBackwards } from '../../../src/compiler/compile.test-kit.ts';
import { encodedDefinitionOf } from '../../golden/pipeline/index.ts';
import type { ProgramSubject } from '../../golden/subjects.ts';
import { type Check, compiledOf, encodedOf, heldNamingItsFile } from '../swept.ts';

function writtenAlike(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  return heldNamingItsFile(subject, (each) => {
    const twin = compiledOf(each, numberBackwards);
    expect(encodedDefinitionOf(twin.definition).hash).toBe(encodedOf(each).hash);
    return 1;
  });
}

export const numbering: Check = { holds: { stating: writtenAlike, example: writtenAlike } };
