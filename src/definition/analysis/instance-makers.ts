/**
 * Whether a program can make an instance (§14, §17.1), whose snapshots a store keeps and another
 * build may read: what only such a reader needs (the legend's keys, the fields entries completing
 * an older value, a cell's shared struct) is left out of every other program's build, a browser's
 * live one above all.
 *
 * An instance runs an ista function it is given: a host's call into a context, by a start running
 * there, or an extern taking one, `spawn` or a runtime's call into a context, which its key spells.
 */

import { memo } from '../../foundation/structures/memo/index.ts';
import { functionKeyHead } from '../keys/extern-key.ts';
import type { CodeFunction, ExternFunction } from '../tables/functions.ts';
import type { Start } from '../tables/index.ts';

/** How an extern's key spells a parameter that is an ista function (../keys/extern-key.ts). */
const istaFunction = functionKeyHead('ista');

/** What of a program says whether it makes instances. */
interface InstanceMakers {
  readonly functions: readonly (
    | Pick<ExternFunction, 'kind' | 'key'>
    | Pick<CodeFunction, 'kind'>
  )[];
  readonly starts: readonly Pick<Start, 'runs'>[];
}

const makers = new WeakMap<InstanceMakers, boolean>();

/** Whether `program` can make an instance (the banner). */
export function makesInstances(program: InstanceMakers): boolean {
  return memo(
    makers,
    program,
    () =>
      program.starts.some(({ runs }) => runs === 'context') ||
      program.functions.some(
        (entry) => entry.kind === 'extern' && entry.key.includes(istaFunction),
      ),
  );
}
