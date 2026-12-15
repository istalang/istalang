/**
 * Every program shows the same with its registers sharing JavaScript names, as a release build
 * names them (src/codegen/registers/names.ts), as with each register named by its index: a name
 * shared by two registers that hold values at once, or by one a catch lets go of and one it must
 * not, changes what the program does, and this row sees it as a difference.
 */

import { expect } from 'vitest';
import { observeCompiled } from '../../golden/pipeline/index.ts';
import type { ProgramSubject } from '../../golden/subjects.ts';
import { type Check, compiledOf, observedOf } from '../swept.ts';

async function namedAlike(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  const shared = await observeCompiled(
    compiledOf(subject).definition,
    subject,
    {},
    { naming: 'shared' },
  );
  expect(shared).toEqual(await observedOf(subject));
  return 1;
}

export const sharedNames: Check = { holds: { stating: namedAlike, example: namedAlike } };
