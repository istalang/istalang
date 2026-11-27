/**
 * A function's qualifiers, its sendability, mark and `async`: what its type keeps of its head
 * (modifiers.ts). A declaration's `extern` and an extern struct's handle stay on the declaration.
 */

import type { Modifiers, ModifierWord } from './modifiers.ts';

/**
 * What a function's head says of it: what its value may capture, its mark (proposal 8, Rule 2),
 * and whether its body may await.
 */
export interface FunctionQualifiers {
  readonly send: ModifierWord<'send'> | undefined;
  readonly kind: ModifierWord<'kind'> | undefined;
  readonly async: ModifierWord<'async'> | undefined;
}

export const unqualified: FunctionQualifiers = {
  send: undefined,
  kind: undefined,
  async: undefined,
};

/**
 * Whether a function of `qualifiers` is async: its body may await, and its call gives a future
 * (§6.4). The one reading of `async` outside the parser and the printers.
 */
export function awaits(qualifiers: FunctionQualifiers): boolean {
  return qualifiers.async !== undefined;
}

/** A function's qualifiers among a head's modifiers. */
export function qualifiersOf({ send, kind, async }: Modifiers): FunctionQualifiers {
  return { send, kind, async };
}
