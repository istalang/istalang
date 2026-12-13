/**
 * The checker's diagnostics of copy demands, codes 5230–5249 (§7.2; proposal 25B, rule 2): where a
 * write would copy an `Array` or a `Map` that no `clone` caused, and the `clone`s that cause one or
 * none, a part of the checker's one catalog (index.ts). A demand stands where the extra holder
 * appears and carries the expression a `clone` fix wraps; a `clone` the demands find unneeded
 * carries the call a fix unwraps.
 */

import type { AnchoredSpan } from '../../syntax/tree/positions.ts';

export const copyTemplates = {
  extraHolder: {
    code: 5230,
    message: (_wrapped: AnchoredSpan, by: CopiedBy) =>
      `This is a second holder of a value ${copiedBy[by]} while another still holds it: write clone(…) around it, so a clone causes the copy (§7.2).`,
  },
  uncausedCopy: {
    code: 5231,
    message: (by: CopiedBy) =>
      `This copies a value ${copiedBy[by]} while two holders hold it, and no clone causes the copy (§7.2).`,
  },
  keptTwice: {
    code: 5232,
    message: (_wrapped: AnchoredSpan) =>
      'This value is kept here a second time, beside where it is kept before: keep clone(…) of it (§7.2).',
  },
  unneededClone: {
    code: 5233,
    severity: 'warning',
    message: (_call: AnchoredSpan, _argument: AnchoredSpan, why: string) =>
      `This clone counts for nothing: ${why} (§7.2).`,
  },
  cloneCausesCopy: {
    code: 5234,
    severity: 'hint',
    message: () => 'This clone causes a copy, paid at the first write after it (§7.2).',
  },
  copyCausedByClone: {
    code: 5235,
    severity: 'hint',
    message: () => 'This write pays a copy a clone causes (§7.2).',
  },
} as const;

/** What copies a value whose second holder a demand is about. */
export type CopiedBy = 'write' | 'call' | 'unseen';

const copiedBy: Readonly<Record<CopiedBy, string>> = {
  write: 'that a later write copies',
  call: 'that a call it runs copies',
  unseen: 'that code running meanwhile may copy',
};
