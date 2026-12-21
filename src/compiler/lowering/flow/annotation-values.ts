/**
 * A call of the prelude's `annotation` as its code runs it (§5.5): the constant the call's type
 * arguments decide in the instance and field loop pass being written, never a run-time lookup, so
 * a loop re-rolled at run time or instances folded into one entry read it as any constant they
 * differ in (tables/folding/operands.ts). Checking only types the call `A?`; its value
 * (`annotationForm`, `none` included) is known once the subject and the key are concrete, as they are
 * here, laid out.
 */

import type { Register } from '../../../definition/operands.ts';
import {
  type AnnotationQuery,
  type AnswerReaders,
  annotationForm,
  concreteQuery,
} from '../../checker/surface/declared/annotations/annotation-answers.ts';
import type { Type } from '../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { FunctionContext } from '../context.ts';
import { constantValue } from '../tables/constants.ts';
import { concreteType } from './variables.ts';

/** The value of `query` in a register of `type`, the call's `A?` as this instance has it. */
export function annotationValue(
  context: FunctionContext,
  query: AnnotationQuery,
  type: Type,
  span: AnchoredSpan,
): Register {
  const { declared } = context.tables;
  const readers: AnswerReaders = {
    checker: context.checker,
    fieldsOf: declared.fieldsOf,
    concreteIn: declared.concreteIn,
  };
  const asked = concreteQuery(query, (each) => concreteType(context, each));
  return context.constant(constantValue(context, annotationForm(readers, asked, type)), type, span);
}
