/**
 * The checker's diagnostics of copy demands, codes 5230–5249 (§7.2; proposal 25B, rule 2): where a
 * write would copy an `Array` or a `Map` that no `clone` caused, and the `clone`s that cause one or
 * none, a part of the checker's one catalog (index.ts). A demand stands where the extra holder
 * appears and carries the expression a `clone` fix wraps; an uncaused copy with no such expression
 * names the variable a fix rebinds to its clone before the write; a `clone` the demands find
 * unneeded carries the call a fix unwraps.
 */

import type { AnchoredSpan } from '../../syntax/tree/positions.ts';

export const copyTemplates = {
  extraHolder: {
    code: 5230,
    message: (_wrapped: AnchoredSpan, by: CopiedBy, other: string | undefined) =>
      `This is a second holder of a value ${copiedBy[by]} while ${other ?? 'another'} still holds it: write clone(…) around it, so a clone causes the copy (§7.2).`,
  },
  uncausedCopy: {
    code: 5231,
    message: (by: CopiedBy, rebound: string | undefined) =>
      `This copies a value ${copiedBy[by]} while two holders hold it, and no clone causes the copy${rebound === undefined ? '' : `: write ${rebound} = clone(${rebound}) before it`} (§7.2).`,
  },
  keptTwice: {
    code: 5232,
    message: (_wrapped: AnchoredSpan) =>
      'This value is kept here a second time, beside where it is kept before: keep clone(…) of it (§7.2).',
  },
  unneededClone: {
    code: 5233,
    severity: 'warning',
    message: (_call: AnchoredSpan, _argument: AnchoredSpan, why: UnneededBy) =>
      `This clone counts for nothing: ${unneededBy[why]} (§7.2).`,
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
export type CopiedBy = 'write' | 'call' | 'unseen' | 'disposal';

const copiedBy: Readonly<Record<CopiedBy, string>> = {
  write: 'that a later write copies',
  call: 'that a call it runs copies',
  unseen: 'that code running meanwhile may copy',
  disposal: 'that a disposal running meanwhile may copy',
};

/** Why a `clone` counts for nothing. */
export type UnneededBy = 'handle' | 'handedOn';

const unneededBy: Readonly<Record<UnneededBy, string>> = {
  handle: 'a handle is shared, never copied, so its clone is the same handle',
  handedOn: 'nothing uses what it clones after it, so the value is handed on as it is',
};
