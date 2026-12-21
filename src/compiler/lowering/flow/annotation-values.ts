/**
 * A call of the prelude's `annotation` as its code runs it (§5.5): the constant the call's type
 * arguments decide in the instance and field loop pass being written, never a run-time lookup, so
 * a loop re-rolled at run time or instances folded into one entry read it as any constant they
 * differ in (tables/folding/operands.ts). Checking only types the call `A?`; which annotation
 * answers it (`annotationAnswer`) is known once the subject and the key are concrete, as they are
 * here, laid out.
 */

import type { Register } from '../../../definition/operands.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { AnnotationQuery } from '../../checker/surface/declared/annotations/annotation-answers.ts';
import {
  type AnswerReaders,
  annotationAnswer,
} from '../../checker/surface/declared/annotations/annotation-answers.ts';
import type { ConstantForm } from '../../checker/surface/declared/constants/constant-form.ts';
import type { Type } from '../../checker/types/type/index.ts';
import { unfolded } from '../../checker/types/type/recursive-types.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { FunctionContext } from '../context.ts';
import { constantValue } from '../tables/constants.ts';
import { noneOf } from '../values/optionals.ts';
import { concreteType } from './variables.ts';

/** The value of `query` in a register of `type`, the call's `A?` as this instance has it. */
export function annotationValue(
  context: FunctionContext,
  query: AnnotationQuery,
  type: Type,
  span: AnchoredSpan,
): Register {
  const concrete = (each: Type) => concreteType(context, each);
  const { declared } = context.tables;
  const readers: AnswerReaders = {
    checker: context.checker,
    fieldsOf: declared.fieldsOf,
    concreteIn: declared.concreteIn,
  };
  const annotation = concrete(query.annotation);
  const { target } = query;
  const answer = annotationAnswer(readers, {
    ...query,
    annotation,
    subject: concrete(query.subject),
    target: target.kind === 'field' ? { kind: 'field', key: concrete(target.key) } : target,
  });
  if (answer === undefined) {
    return noneOf(context, type, span);
  }
  const holder = unfolded(type);
  if (holder.kind !== 'union') {
    return unreachable(`An optional is a union, never a ${holder.kind}.`);
  }
  const form: ConstantForm = { kind: 'member', holder, member: annotation, value: answer.form };
  const value = constantValue(context, form, (each) =>
    declared.concreteIn(answer.substitution, each),
  );
  return context.constant(value, type, span);
}
