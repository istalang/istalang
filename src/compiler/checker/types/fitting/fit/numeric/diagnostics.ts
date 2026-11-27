/** A failed contextual numeric construction is reported only at a committed use. Candidate
 * probes read the same outcome without publishing diagnostics or conversions. */

import type { AnchoredSpan } from '../../../../../syntax/tree/positions.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { typeText } from '../../../text/type-text.ts';
import type { Type } from '../../../type/index.ts';
import type { TypeRules } from '../../../type/type-rules.ts';
import type { TypedProducer } from '../../producer.ts';
import { numericEvidence } from '../../producer.ts';
import { type NumericRules, numericConstruction } from './index.ts';

export function numericDiagnostic(
  reason: 'ambiguous' | 'outOfRange',
  span: AnchoredSpan,
  found: Type,
  expected: Type,
) {
  return reason === 'ambiguous'
    ? checkerDiagnostics.severalConversions(span, typeText(found), typeText(expected))
    : checkerDiagnostics.numericOutOfRange(span, typeText(expected));
}

/** Why an otherwise numeric destination cannot construct the producer. */
export function numericMisfit(
  rules: NumericRules & Pick<TypeRules, 'memberUnionOf'>,
  arg: TypedProducer,
  expected: Type,
  at: AnchoredSpan,
) {
  const attempt = numericConstruction(numericEvidence(arg, rules), expected, rules);
  return typeof attempt === 'string'
    ? numericDiagnostic(attempt, at, arg.type, expected)
    : undefined;
}
