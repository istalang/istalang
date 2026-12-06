/**
 * How a call's head kind settles where no bound does (§9.2; proposal 23, Rule 6). A mark or
 * sendability parameter settles as any type parameter does, by its bounds, else its written
 * default, but for one fallback: the callee's own kind, the one its head names (`Signature.kind`),
 * where it stands for one of the two kinds (`K in Persistence`), is the kind of the code making the
 * call (`UseSite.codeKind`), the call-site seam the settling handler reads: `time.delay(5s)` is an
 * ista timer in ista code, a `K` timer in `K` code. A kind decided otherwise is the call rule's to
 * report, naming the call (resolution/applying/call-kinds.ts), and simple code, which is of neither
 * kind, gives one the member check refuses (member-arguments.ts).
 */

import type { UseSite } from '../../../contexts/use-site.ts';
import type { Settling } from '../../../types/inference/settling/settle.ts';
import { isOneKind } from '../../../types/marks/marks.ts';
import type { Signature } from '../../choosing/choice.ts';

/** `settling`, the head kind of `signature` nothing fixes, nor a default, settled at `site`. */
export function headKindSettledAt(
  site: UseSite,
  signature: Pick<Signature, 'typeParameters' | 'kind'>,
  settling: Settling,
): Settling {
  const head = signature.kind();
  const { codeKind } = site;
  if (
    head.kind !== 'parameter' ||
    !signature.typeParameters.some((parameter) => parameter === head.declaration) ||
    codeKind === undefined ||
    !isOneKind(site.checker, head)
  ) {
    return settling;
  }
  return {
    ...settling,
    defaultOf: (key, found) =>
      settling.defaultOf(key, found) ?? (key === head.declaration ? codeKind : undefined),
  };
}
