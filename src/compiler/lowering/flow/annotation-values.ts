/**
 * A call of the prelude's `annotation` as its code runs it (§5.5): the constant the call's type
 * arguments decide in the instance and field loop pass being written, never a run-time lookup, so
 * a loop re-rolled at run time or instances folded into one entry read it as any constant they
 * differ in (tables/folding/operands.ts).
 *
 * - **Decided here alone.** Checking only types the call `A?`; which annotation answers it is known
 *   once the struct and the key are concrete, which only lowering sees.
 * - **A match is identity** of the annotation's type, its declaration's type parameters given the
 *   struct's type arguments, with the type asked for: `@Tag<T>` on `Box<T>` answers
 *   `annotation<Tag<Int>, Box<Int>>()`. A field's annotations name none of them (§5.5).
 * - **`TypeName`** is no annotation any declaration carries: asked of a declared struct's
 *   declaration, it is that struct's name, as written, its module and type arguments left out.
 */

import type { Register } from '../../../definition/operands.ts';
import { wellKnown } from '../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { CheckedAnnotation } from '../../checker/surface/declared/checked-annotation.ts';
import type { ConstantForm } from '../../checker/surface/declared/constant-form.ts';
import type { Computation } from '../../checker/surface/flow/flow-ir.ts';
import { sameNormalForm } from '../../checker/types/identity/identity.ts';
import {
  noSubstitution,
  type Substitution,
  substitutionFor,
} from '../../checker/types/parts/substitution.ts';
import type { NominalType, Type } from '../../checker/types/type/index.ts';
import { unfolded } from '../../checker/types/type/recursive-types.ts';
import { wellKnownArguments } from '../../checker/types/type/well-known.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { FunctionContext } from '../context.ts';
import { constantValue } from '../tables/constants.ts';
import { noneOf } from '../values/optionals.ts';
import { concreteType } from './variables.ts';

type AnnotationQuery = Extract<Computation, { readonly kind: 'annotation' }>;

/**
 * What answers a query: a form, and how the types it names are laid out where its declaration's
 * type parameters name them; as any constant's where it leaves that out.
 */
interface Answer {
  readonly form: ConstantForm;
  readonly concrete?: (type: Type) => Type;
}

/** The value of `query` in a register of `type`, the call's `A?` as this instance has it. */
export function annotationValue(
  context: FunctionContext,
  query: AnnotationQuery,
  type: Type,
  span: AnchoredSpan,
): Register {
  const annotation = concreteType(context, query.annotation);
  const answer = answerOf(context, annotation, query);
  if (answer === undefined) {
    return noneOf(context, type, span);
  }
  const holder = unfolded(type);
  if (holder.kind !== 'union') {
    return unreachable(`An optional is a union, never a ${holder.kind}.`);
  }
  const form: ConstantForm = { kind: 'member', holder, member: annotation, value: answer.form };
  return context.constant(constantValue(context, form, answer.concrete), type, span);
}

function answerOf(
  context: FunctionContext,
  annotation: Type,
  { subject, target }: AnnotationQuery,
): Answer | undefined {
  const struct = concreteType(context, subject);
  return target.kind === 'field'
    ? fieldAnswer(context, annotation, struct, concreteType(context, target.key))
    : declarationAnswer(context, annotation, struct);
}

/** The annotation `annotation` on the field of `struct` that `key`, a literal, names. */
function fieldAnswer(
  context: FunctionContext,
  annotation: Type,
  struct: Type,
  key: Type,
): Answer | undefined {
  if (key.kind !== 'literal') {
    return unreachable(`An instantiation makes a field's key a literal, never a ${key.kind}.`);
  }
  const field = context.tables.declared.fieldsOf(struct)?.find((each) => each.name === key.value);
  const annotations = field === undefined ? [] : context.checker.annotations.ofField(field);
  return matching(context, annotations, annotation, noSubstitution);
}

/** The annotation `annotation` on `struct`'s declaration, its `TypeName` its own name. */
function declarationAnswer(
  context: FunctionContext,
  annotation: Type,
  struct: Type,
): Answer | undefined {
  if (struct.kind !== 'nominal') {
    return undefined;
  }
  const { checker } = context;
  const { declaration } = struct.entity;
  if (isTypeName(checker, annotation)) {
    const name: ConstantForm = { kind: 'primitive', value: declaration.name.text };
    return { form: { kind: 'struct', type: annotation, fields: [name] } };
  }
  const substitution = substitutionFor(declaration.typeParameters, struct.arguments);
  return matching(context, checker.annotations.ofDeclarationOf(struct), annotation, substitution);
}

/** The one of `annotations` whose type, given `substitution`, is `annotation`. */
function matching(
  context: FunctionContext,
  annotations: readonly CheckedAnnotation[],
  annotation: Type,
  substitution: Substitution,
): Answer | undefined {
  const concrete = (type: Type) => context.tables.declared.concreteIn(substitution, type);
  const found = annotations.find((each) => sameNormalForm(concrete(each.type), annotation));
  return found && { form: found.form, concrete };
}

function isTypeName(
  checker: FunctionContext['checker'],
  annotation: Type,
): annotation is NominalType {
  return (
    annotation.kind === 'nominal' &&
    wellKnownArguments(checker, wellKnown.typeName, annotation) !== undefined
  );
}
