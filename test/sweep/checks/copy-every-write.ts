/**
 * Every program shows the same when every write copies, even a value with one holder, as when a
 * write changes a value in place where nothing else holds it (proposal 25B, rule 3): counting
 * holders exactly is how the runtime keeps value semantics (§7.2), and copying on every write keeps
 * them whatever the counts say. A missed hold writes in place silently; this row sees it as a
 * difference. Each commit also audits every holder count against what holds it
 * (runtime/host/instances/snapshot/count-audit.ts), as crash-every-await's do, so every program
 * that commits is audited, crash-every-await skipping those that can't crash. What it holds of a
 * program is the run in that mode.
 */

import { expect } from 'vitest';
import { observeCompiled } from '../../golden/pipeline/index.ts';
import type { ProgramSubject } from '../../golden/subjects.ts';
import { type Check, compiledOf, observedOf } from '../swept.ts';

async function copiesAlike(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  const { definition, start } = compiledOf(subject);
  const copying = await observeCompiled(definition, subject, start, {
    holderTestMode: { copiesEveryWrite: true, audits: true },
  });
  expect(copying).toEqual(await observedOf(subject));
  return 1;
}

export const copyEveryWrite: Check = {
  holds: { stating: copiesAlike, example: copiesAlike },
};
