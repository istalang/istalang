/**
 * Running over a struct's fields (§11.2): a field loop, an array comprehension and a struct
 * comprehension each check what their header heads once per pass over the fields it visits
 * (`fieldPassesOver`). Over a value's fields, its subject is checked once, and the header's key and
 * value take apart the pair of the pass's key and value; over a type's keys, the key the header
 * declares stands for the pass's (contexts/passes/passes.ts `keyBinding`). A subject with no fields
 * to visit is reported, and what the header heads checked once with nothing known of them, so each
 * mistake in it is still found.
 */

import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { FieldHeader, FieldLoopHeader } from '../../../syntax/expressions/collections.ts';
import { writtenMemberOf } from '../../../syntax/types/conditions.ts';
import type { BodyContext, CheckedPasses } from '../../contexts/body/body-context.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { FieldPassType } from '../../contexts/passes/passes.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { unionOf } from '../../types/algebra/index.ts';
import { typeText } from '../../types/text/type-text.ts';
import { keysOf } from '../../types/traits/fields/field-types.ts';
import { partitionKeys } from '../../types/traits/fields/struct-keys.ts';
import { keyParameter, type Type } from '../../types/type/index.ts';
import { errorType, isPrimitive, neverType } from '../../types/type/primitives.ts';
import { tupleType } from '../../types/type/tuples.ts';
import { keyedFieldType, knownKeys } from '../../types/type/type-rules.ts';
import { declareTargets } from '../patterns/targets.ts';

/** The passes over the fields `header` visits, which this checks. */
export function checkedFieldPasses(
  context: BodyContext,
  header: FieldLoopHeader,
): readonly FieldPassType[] {
  const passes =
    header.kind === 'TypeBinder' ? typePasses(context, header) : valuePasses(context, header);
  return passes ?? [{ visits: { kind: 'none' }, key: errorType, value: errorType }];
}

/**
 * The passes over the fields of `header`'s subject, reported when it has none. Its passes read its
 * fields at once, so it is read settled, never open in a scope.
 */
function valuePasses(
  context: BodyContext,
  header: FieldHeader,
): readonly FieldPassType[] | undefined {
  const subject = context.settled(header.subject);
  const passes = fieldPassesOver(context.checker, subject, header);
  if (passes === undefined && subject.kind !== 'error') {
    context.report(checkerDiagnostics.fieldLoopSubject(header.subject.span, typeText(subject)));
  }
  return passes;
}

/**
 * The passes over the keys of the type `header`'s `keyof` names, whose resolution reports a type
 * with none.
 */
function typePasses(
  context: BodyContext,
  header: TypeBinder,
): readonly FieldPassType[] | undefined {
  const keys = writtenMemberOf(header);
  return keys?.kind !== 'KeyofType' || context.resolveType(keys).kind === 'error'
    ? undefined
    : fieldPassesOver(context.checker, context.resolveType(keys.owner), header);
}

/** The type whose fields `header` visits, as the pass being checked reads it. */
export function visitedType(context: BodyContext, header: FieldLoopHeader): Type {
  if (header.kind === 'FieldHeader') {
    return context.typeOf(header.subject);
  }
  const keys = writtenMemberOf(header);
  return keys?.kind === 'KeyofType' ? context.resolveType(keys.owner) : errorType;
}

/**
 * Runs `each` once per pass of `passes`, `header`'s key bound to the pass's: over a value's fields,
 * its key and value; over a type's keys, the key it declares, as its name records for tools.
 */
export function inFieldPasses(
  context: BodyContext,
  header: FieldLoopHeader,
  passes: readonly FieldPassType[],
  each: (pass: FieldPassType) => void,
): CheckedPasses {
  // Each pass reads its own field under the one name, so none reads what another's checking learned.
  const { narrowing } = context;
  const start = narrowing.current;
  return context.fieldPasses(header, passes, (pass) => {
    narrowing.within(start, () => {
      if (header.kind === 'FieldHeader') {
        declareTargets(context, header, tupleType([pass.key, pass.value]));
      } else {
        context.recordWritten(header.name, pass.key);
      }
      each(pass);
    });
  });
}

/**
 * The passes a field loop's body is checked in over a value of `subject`, or its keys (§11.2): one
 * per key a literal names, its value that field's type; and, for the keys not known yet, one pass whose key
 * is a member parameter keyed by `header` ranging over them, its value the field that key names;
 * a struct with no field, or a subject with no value (§4.1), one pass visiting none (`noFieldPass`).
 * Undefined when `subject` has no keys.
 */
function fieldPassesOver(
  checker: CheckerContext,
  subject: Type,
  header: FieldLoopHeader,
): readonly FieldPassType[] | undefined {
  if (isPrimitive(subject, 'Never')) {
    return [noFieldPass];
  }
  const keys = knownKeys(keysOf(checker, subject, []));
  if (keys === undefined) {
    return undefined;
  }
  const domain = partitionKeys(checker, keys);
  const pass = (visits: FieldPassType['visits'], key: Type): FieldPassType => ({
    visits,
    key,
    value: keyedFieldType(checker.typeRules, subject, key),
  });
  const passes = domain.named.map(({ name, key }) => pass({ kind: 'field', name }, key));
  if (domain.remaining.length > 0) {
    passes.push(
      pass({ kind: 'others' }, keyParameter(header, unionOf(domain.remaining, checker.typeRules))),
    );
  }
  return passes.length === 0 ? [noFieldPass] : passes;
}

/**
 * The pass over a struct with no field: its body never runs, so it is checked once for the mistakes
 * that don't depend on a field, its key and value of type `Never` (`keyof({})`), whose operations
 * report nothing (constructs/expressions/stopped-operations.ts).
 */
const noFieldPass: FieldPassType = { visits: { kind: 'none' }, key: neverType, value: neverType };
