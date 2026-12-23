/**
 * An annotation's value (§5.5): a struct value of an annotation type, computed at compile time as
 * a top-level constant's is (§5.1), but holding no value of an `any` type at any depth: it is kept
 * with what it annotates, a type or function entry laid out before every type an `any` type holds
 * is known (lowering/tables/type-table/layouts.ts).
 */

import type { ModuleId } from '../../../program/module-ids.ts';
import type { Annotation } from '../../../syntax/items.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import {
  type CheckedAnnotation,
  canAnnotate,
} from '../../surface/declared/annotations/checked-annotation.ts';
import { formsIn } from '../../surface/declared/constants/constant-form.ts';
import { typeText } from '../../types/text/type-text.ts';
import { computeConstant, computedValues } from '../computation/index.ts';
import type { ConstantCalls } from '../computation/scope.ts';

/** An annotation calls no function (§5.5): its value is one for every instantiation it annotates. */
const annotationCalls = { kind: 'refused' } as const satisfies ConstantCalls;

/** `node`'s value as an annotation, `checked` its body; undefined after reporting why it isn't one. */
export function annotationValue(
  checker: CheckerContext,
  { module, node, checked }: { module: ModuleId; node: Annotation; checked: CheckedBody },
): CheckedAnnotation | undefined {
  const type = checked.result;
  if (type.kind === 'error') {
    return undefined;
  }
  if (type.kind !== 'nominal' || !canAnnotate(type.entity)) {
    checker.report(module, checkerDiagnostics.notAnnotation(node.value.span, typeText(type)));
    return undefined;
  }
  const outcome = computeConstant(node.value, {
    checker,
    owner: { kind: 'annotation', module, annotation: node },
    body: checked,
    module,
    valueNamed: (name) => checker.constantNamed(module, name),
    calls: annotationCalls,
  });
  if (outcome.kind === 'refused') {
    const { span } = outcome.part;
    checker.report(
      module,
      checkerDiagnostics.annotationNotConstant(span, computedValues(annotationCalls)),
    );
  }
  if (outcome.kind !== 'computed') {
    return undefined;
  }
  if ([...formsIn(outcome.form)].some((part) => part.kind === 'any')) {
    checker.report(module, checkerDiagnostics.annotationHoldsAny(node.value.span));
    return undefined;
  }
  return { node, type, form: outcome.form };
}
