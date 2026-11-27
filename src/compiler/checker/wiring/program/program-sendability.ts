/**
 * What values of each type let a function capturing them be, and whether they reach a disposable
 * (types/traits/derived/sendability.ts), kept as an entry per type, so every rule asking it
 * (Sendable, Inert, captures, the lifetime rule and lowering's disposal counts) reads one answer,
 * which a later revision takes over where what its fold read answers alike.
 */

import type { CheckerContext } from '../../contexts/context.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { sendabilityOfValues } from '../../types/traits/derived/sendability.ts';
import type { Type } from '../../types/type/index.ts';

/** The checker's sendability query over `checker`'s entries. */
export function programSendability(checker: CheckerContext): CheckerContext['sendabilityOf'] {
  const sendabilities = checker.entries.table({
    name: 'sendability',
    compute: (_key: string, type: Type) => sendabilityOfValues(checker, type),
    equal: (first, second) =>
      first.relevance === second.relevance && sameNormalForm(first.level, second.level),
  });
  return (type) => sendabilities.get(checker.typeKeys.typeKey(type), type);
}
