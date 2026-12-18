/**
 * The functions a top-level constant holds, each with what a host starts it as (§17.3): a named
 * function at the instance written there, and a lambda as a start of its own, keyed by the
 * constant's key with its place spelled after the name (`/pkg/app.page.open(Int)`), its whole
 * value's by the name alone. A whole build's starts and a program interface's export both read this
 * one walk, so a function an exported constant holds has a key exactly when the build lists its
 * start, which is where `runtime.keyOf` finds it.
 *
 * - **Typed as its place types it**: a lambda starts as the function type where it stands (a
 *   field's, an element's, the constant's own for its whole value), whatever conversion its value
 *   took, as reading the constant there gives it.
 * - **A place is named by the language's names**: a struct's or variant's field, an item, a map's
 *   value at a key a key can spell (a primitive). A map keyed by anything else, whose place no key
 *   could name, holds no start.
 */

import type {
  HoldingPath,
  HoldingStep,
} from '../../../../../foundation/language/values/constant-data.ts';
import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { instanceOf } from '../../../../checker/surface/calls/witness-closing/index.ts';
import {
  type ConstantForm,
  lambdaRunBy,
} from '../../../../checker/surface/declared/constant-form.ts';
import type { Type } from '../../../../checker/types/type/index.ts';
import { tupleElements } from '../../../../checker/types/type/tuples.ts';
import { arrayElement, wellKnownArguments } from '../../../../checker/types/type/well-known.ts';
import type { ConstantDeclaration } from '../../../../syntax/declarations/index.ts';
import type { Lowering } from '../../../context.ts';
import type { InstanceEntry, StartTarget } from '../../../tables/entries.ts';

/** A function value computed at compile time. */
export type FunctionForm = Extract<ConstantForm, { kind: 'function' }>;

/** A function a constant holds, and what a host starts it as. */
export interface HeldFunction {
  readonly form: FunctionForm;
  readonly target: StartTarget;
}

/** Each function `constant` holds that a host could start, in its value's order (the banner). */
export function heldFunctionsOf(
  { checker, tables }: Lowering,
  constant: ConstantDeclaration,
): readonly HeldFunction[] {
  const written = tables.declared.writtenConstantOf(constant);
  const walk = (form: ConstantForm, type: Type | undefined, path: HoldingPath): HeldFunction[] => {
    const at = (part: ConstantForm, partType: Type | undefined, step: HoldingStep) =>
      walk(part, partType, [...path, step]);
    switch (form.kind) {
      case 'function': {
        const target = namedStartOf(form) ?? heldLambda(constant, form, type, path);
        return target === undefined ? [] : [{ form, target }];
      }
      case 'struct': {
        const fields = tables.declared.fieldsOf(form.type) ?? [];
        return form.fields.flatMap((part, index) => {
          const field = fields[index] ?? unreachable(`No field is laid out at position ${index}.`);
          return at(part, field.type, { kind: 'field', name: field.name });
        });
      }
      case 'variant': {
        const variant = tables.declared
          .variantsOf(form.type)
          ?.find(({ name }) => name === form.name);
        return form.fields.flatMap((part, position) => {
          const field = variant?.fields[position] ?? unreachable('A variant value has its fields.');
          return at(part, field.type, { kind: 'variantField', name: field.name, position });
        });
      }
      case 'tuple':
        return form.elements.flatMap((part, index) =>
          at(part, type === undefined ? undefined : tupleElements(type)?.[index], {
            kind: 'item',
            index,
          }),
        );
      case 'array': {
        const element = type === undefined ? undefined : arrayElement(checker, type);
        return form.elements.flatMap((part, index) => at(part, element, { kind: 'item', index }));
      }
      case 'map': {
        const [, valueType] =
          type === undefined ? [] : (wellKnownArguments(checker, wellKnown.map, type) ?? []);
        return form.entries.flatMap(([key, value]) =>
          key.kind === 'primitive' ? at(value, valueType, { kind: 'entry', key: key.value }) : [],
        );
      }
      case 'member':
      case 'any':
        return walk(form.value, form.member, path);
      case 'primitive':
      case 'decimal':
        return [];
      default: {
        const unhandled: never = form;
        return unhandled;
      }
    }
  };
  return written?.form === undefined ? [] : walk(written.form, written.type, []);
}

/** The instance a named function's value starts, through every conversion; none for a lambda. */
export function namedStartOf(form: FunctionForm): InstanceEntry | undefined {
  const { code } = form;
  switch (code.kind) {
    case 'named':
      return { kind: 'instance', instance: instanceOf(code.call) };
    case 'converted':
      return code.value.kind === 'function' ? namedStartOf(code.value) : undefined;
    case 'lambda':
      return undefined;
    default: {
      const unhandled: never = code;
      return unhandled;
    }
  }
}

/** `form`, at `path` in `constant`'s value, as the lambda a host starts there; none for another. */
function heldLambda(
  constant: ConstantDeclaration,
  form: FunctionForm,
  type: Type | undefined,
  path: HoldingPath,
): StartTarget | undefined {
  return lambdaRunBy(form) !== undefined && type?.kind === 'function'
    ? { kind: 'heldLambda', constant, path, form, type }
    : undefined;
}
