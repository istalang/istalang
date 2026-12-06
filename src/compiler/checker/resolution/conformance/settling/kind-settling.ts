/**
 * How a call's mark and sendability parameters settle where no bound does (§9.2; proposal 23,
 * Rule 6). A mark parameter settles as any type parameter does, by its bounds, else its written
 * default; two take a fallback here:
 *
 * - The callee's own kind, the one its head names (`Signature.kind`), where it stands for one of
 *   the two kinds (`K in Persistence`), is the kind of the code making the call
 *   (`UseSite.codeKind`), the call-site seam the settling handler reads: `time.delay(5s)` is an
 *   ista timer in ista code, a `K` timer in `K` code. A kind decided otherwise is the call rule's
 *   to report, naming the call (resolution/applying/call-kinds.ts), and simple code, which is of
 *   neither kind, gives one the member check refuses (member-arguments.ts).
 * - A sendability parameter settles to `"sendable"`, its order's bottom.
 */

import type { UseSite } from '../../../contexts/use-site.ts';
import type { Settling } from '../../../types/inference/settling/settle.ts';
import { isOneKind } from '../../../types/marks/marks.ts';
import type { OpenKey, Type } from '../../../types/type/index.ts';
import type { Signature } from '../../choosing/choice.ts';

/**
 * `settling`, each mark or sendability parameter of `signature` nothing fixes, nor a default,
 * settled at `site`.
 */
export function kindsSettledAt(
  site: UseSite,
  signature: Pick<Signature, 'typeParameters' | 'kind'>,
  settling: Settling,
): Settling {
  const head = signature.kind();
  const fallbacks = new Map<OpenKey, Type>(
    signature.typeParameters.flatMap((parameter): [OpenKey, Type][] => {
      const order = site.checker.fitting.qualifierOf(parameter);
      if (order !== undefined) {
        return [[parameter, order.bottom]];
      }
      const isHead = head.kind === 'parameter' && head.declaration === parameter;
      const { codeKind } = site;
      return isHead && codeKind !== undefined && isOneKind(site.checker, head)
        ? [[parameter, codeKind]]
        : [];
    }),
  );
  return fallbacks.size === 0
    ? settling
    : {
        ...settling,
        defaultOf: (key, found) => settling.defaultOf(key, found) ?? fallbacks.get(key),
      };
}
