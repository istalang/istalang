/**
 * A wider struct where a struct type is expected (§5.2): a value fits a struct type only with
 * exactly its fields, so one holding every field of it and more is refused, and the report names
 * the open form that takes it, `<S extends Point>` or a shape (§8.5, §8.6), instead of the bare
 * mismatch. Wider means the found struct, its extra fields left out, is the expected one: a field
 * of another type is a plain mismatch, which no open form mends.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import { concerning } from '../../../contexts/diagnostic-about.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { sameNormalForm } from '../../identity/identity.ts';
import { typeTextsTogether } from '../../text/type-text.ts';
import {
  type AnonymousStructType,
  anonymousStructType,
  type FieldMember,
  type Type,
} from '../../type/index.ts';
import type { Fitting } from './index.ts';

/** The report for `found`, a struct wider than the struct type `expected`, at `at`; else undefined. */
export function widerStructMisfit(
  fitting: Fitting,
  at: AnchoredSpan,
  found: Type,
  expected: Type,
): Diagnostic<AnchoredSpan> | undefined {
  if (!isWider(fitting, found, expected)) {
    return undefined;
  }
  const [expectedText = '', foundText = ''] = typeTextsTogether(
    [expected, found],
    fitting.packageOf,
  );
  const named = expected.kind === 'nominal' ? expectedText : undefined;
  return concerning(checkerDiagnostics.widerStruct(at, expectedText, foundText, named), {
    involves: [expected, found],
  });
}

/** Whether `found` holds every field of the struct type `expected`, alike, and more (the banner). */
function isWider(fitting: Fitting, found: Type, expected: Type): boolean {
  const asked = structOf(fitting, expected);
  const whole = structOf(fitting, found);
  if (asked === undefined || whole === undefined || whole.fields.length <= asked.fields.length) {
    return false;
  }
  const names = new Set(asked.fields.map((field) => field.name));
  const narrowed = structOf(fitting, found, (field) => names.has(field.name));
  return narrowed !== undefined && sameNormalForm(narrowed, asked);
}

/** `type` as an anonymous struct type, those of its fields `include` keeps: a declared struct's. */
function structOf(
  fitting: Fitting,
  type: Type,
  include?: (field: FieldMember) => boolean,
): AnonymousStructType | undefined {
  if (type.kind !== 'anonymous') {
    return fitting.anonymousStructOf(type, include);
  }
  return include === undefined
    ? type
    : anonymousStructType(type.origin, type.fields.filter(include));
}
