/**
 * What a constant's call gave, read back as the form the checker computes (§5.1; orm-foundations
 * design §2): the inverse of lowering a form into a persisted value (tables/constants.ts
 * `constantValue`), one home, so a constant whose value a call made is a form like any other.
 *
 * - **Read by its type.** A run's value names its types and functions by the side program's
 *   numbers, so each part is read as the type the call's result says it is, laid out (`concrete`,
 *   `outerLayoutOf`): a struct's fields and an enum's variant by the checker's declared fields, a
 *   union's or an `any` type's variant by the members the side program's tables gave it
 *   (type-table/index.ts).
 * - **A function value** is the code its closure runs, found by the key its entry is numbered by
 *   in the side program (`loweredByNumber`): a named function's own entry, a lambda a constant's
 *   value wrote (one its arguments passed in), and a function value converted to a wider function
 *   type, its wrapping entry capturing the value it converts, each as tables/constants.ts writes
 *   it. A lambda the call made has its code in the side program alone, which the checker can't read
 *   its captures from, so it can't be a form; nor can a function only a kept std entry refers to
 *   (tables/std/std-reuse.ts), nor a handle, nor a value of a type a host or the std implements
 *   (but a `Decimal`): each is refused, saying what it was.
 */

import type { Value } from '../../../../definition/values/values.ts';
import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { FunctionInstance } from '../../../checker/surface/calls/witness-closing/index.ts';
import type { ConstantEvaluation } from '../../../checker/surface/declared/constants/constant-evaluator.ts';
import {
  type ConstantClosureOwner,
  type ConstantCode,
  type ConstantForm,
  type FunctionForm,
  formSemantics,
} from '../../../checker/surface/declared/constants/constant-form.ts';
import type { NominalType, Type, UnionType } from '../../../checker/types/type/index.ts';
import { isLiteralOrNone } from '../../../checker/types/type/literals.ts';
import { outerLayoutOf } from '../../../checker/types/type/recursive-types.ts';
import { wellKnownArguments } from '../../../checker/types/type/well-known.ts';
import type { Lowering } from '../../context.ts';
import type { LoweredEntry } from '../../tables/entries.ts';
import type { BodyOwner } from '../../tables/instances/index.ts';

/** Why a result has no form: what it holds that none can be. */
class Unconvertible {
  readonly what: string;

  constructor(what: string) {
    this.what = what;
  }
}

/** What reading a result back takes: the side program's lowering, and its entries by number. */
interface Reading {
  readonly lowering: Lowering;
  readonly entries: ReadonlyMap<bigint, LoweredEntry>;
  readonly functionKeys: readonly bigint[];
}

/** `value`, which a call of the side program `lowering` wrote gave, read as a form of `type`. */
export function resultForm(
  lowering: Lowering,
  functionKeys: readonly bigint[],
  value: Value,
  type: Type,
): ConstantEvaluation {
  const reading = { lowering, entries: lowering.tables.loweredByNumber(), functionKeys };
  try {
    return { form: formOf(reading, value, type) };
  } catch (error) {
    if (error instanceof Unconvertible) {
      return { failure: { kind: 'unconvertible', what: error.what } };
    }
    throw error;
  }
}

function formOf(reading: Reading, value: Value, written: Type): ConstantForm {
  const type = outerLayoutOf(reading.lowering.tables.declared.concrete(written));
  switch (type.kind) {
    case 'primitive':
    case 'literal':
      return primitiveForm(value);
    case 'nominal':
      return nominalForm(reading, value, type);
    case 'anonymous':
      return {
        kind: 'struct',
        type,
        fields: fieldForms(reading, composite(value, 'struct').fields, type),
      };
    case 'tuple': {
      const { elements } = composite(value, 'tuple');
      return {
        kind: 'tuple',
        elements: type.elements.map((each, at) => formOf(reading, elements[at] ?? null, each)),
      };
    }
    case 'union':
      return memberForm(reading, value, type);
    case 'any': {
      const { variant, fields } = composite(value, 'variant');
      const member = reading.lowering.tables.types.finishedAnyMembers(type)[variant];
      if (member === undefined) {
        throw new Unconvertible(`a value no member of ${type.kind} holds`);
      }
      return {
        kind: 'any',
        holder: type,
        member,
        value: formOf(reading, fields[0] ?? null, member),
      };
    }
    case 'function':
      return functionForm(reading, value);
    default:
      throw new Unconvertible(`a value of a type no constant holds (${type.kind})`);
  }
}

/** A primitive's or a literal's value as it is. */
function primitiveForm(value: Value): ConstantForm {
  if (value === null || typeof value !== 'object') {
    return { kind: 'primitive', value };
  }
  throw new Unconvertible(`a ${value.kind} where a primitive was expected`);
}

/** An enum's variant, a struct, an array, a map or a `Decimal`, of the nominal `type`. */
function nominalForm(reading: Reading, value: Value, type: NominalType): ConstantForm {
  const { checker, tables } = reading.lowering;
  if (wellKnownArguments(checker, wellKnown.decimal, type) !== undefined) {
    const [units, scale] = composite(value, 'extern').payload as readonly [bigint, bigint];
    return { kind: 'decimal', type, units, scale };
  }
  const element = wellKnownArguments(checker, wellKnown.array, type)?.[0];
  if (element !== undefined) {
    const { elements } = composite(value, 'array');
    return { kind: 'array', elements: elements.map((each) => formOf(reading, each, element)) };
  }
  const [key, item] = wellKnownArguments(checker, wellKnown.map, type) ?? [];
  if (key !== undefined && item !== undefined) {
    const { entries } = composite(value, 'map');
    return formSemantics.mapOf(
      entries.map(([k, v]) => [formOf(reading, k, key), formOf(reading, v, item)] as const),
    );
  }
  const variants = tables.declared.variantsOf(type);
  if (variants !== undefined) {
    const { variant, fields } = composite(value, 'variant');
    const declared = variants[variant];
    if (declared === undefined) {
      throw new Unconvertible(`a variant ${type.entity.declaration.name.text} doesn't declare`);
    }
    return {
      kind: 'variant',
      type,
      name: declared.name,
      fields: declared.fields.map((field, at) => formOf(reading, fields[at] ?? null, field.type)),
    };
  }
  if (tables.declared.fieldsOf(type) !== undefined && isComposite(value, 'struct')) {
    return { kind: 'struct', type, fields: fieldForms(reading, value.fields, type) };
  }
  throw new Unconvertible(
    `a value of ${type.entity.declaration.name.text}, which a host or the std implements`,
  );
}

/** A struct's fields, each as the declared field at its place in the layout. */
function fieldForms(reading: Reading, fields: readonly Value[], type: Type): ConstantForm[] {
  const declared = reading.lowering.tables.declared.fieldsOf(type) ?? [];
  return declared.map((field, at) => formOf(reading, fields[at] ?? null, field.type));
}

/** A union's value: the member its variant stands for, holding nothing for a literal or `none`. */
function memberForm(reading: Reading, value: Value, type: UnionType): ConstantForm {
  const { variant, fields } = composite(value, 'variant');
  const member = reading.lowering.tables.types.unionMembers(type)[variant];
  if (member === undefined) {
    throw new Unconvertible('a value no member of its union holds');
  }
  const held: ConstantForm = isLiteralOrNone(member)
    ? { kind: 'primitive', value: member.kind === 'literal' ? member.value : null }
    : formOf(reading, fields[0] ?? null, member);
  return { kind: 'member', holder: type, member, value: held };
}

/** The function value a closure is: as tables/constants.ts writes each `ConstantCode` (the banner). */
function functionForm(reading: Reading, value: Value): FunctionForm {
  const closure = composite(value, 'closure');
  const number = reading.functionKeys[closure.function];
  const entry = number === undefined ? undefined : reading.entries.get(number);
  const [captured, ...more] = closure.captures;
  switch (entry?.kind) {
    case 'instance':
      if (captured === undefined) {
        return { kind: 'function', code: namedCode(reading, entry.instance) };
      }
      break;
    case 'nested': {
      const { owner, node } = entry.nested;
      if (captured === undefined && node.kind === 'Lambda' && isConstantOwner(owner)) {
        return { kind: 'function', code: { kind: 'lambda', lambda: node, owner } };
      }
      throw new Unconvertible('a lambda the call made');
    }
    case 'wrapping':
      if (captured !== undefined && more.length === 0) {
        const { from, to } = entry;
        return {
          kind: 'function',
          code: { kind: 'converted', from, to, value: functionForm(reading, captured) },
        };
      }
      break;
    case undefined:
      throw new Unconvertible("a function only the std's code refers to");
    default:
      break;
  }
  throw new Unconvertible('a function value the call made');
}

/** A named function's code: its instance's own entry takes every parameter as passed, in order. */
function namedCode(reading: Reading, instance: FunctionInstance): ConstantCode {
  const { parameters } = reading.lowering.tables.declared.writtenSignatureOf(instance.declaration);
  const binding = parameters.map((_, index) => ({ kind: 'argument', index }) as const);
  return { kind: 'named', instance, binding };
}

/** Whether a lambda's body belongs to a value compile time computes, as a constant's does. */
function isConstantOwner(owner: BodyOwner): owner is ConstantClosureOwner {
  return owner.kind === 'constant' || owner.kind === 'annotation' || owner.kind === 'defaults';
}

type Composite = Exclude<Value, null | boolean | string | bigint | number>;

/** Whether `value` is a composite of `kind`. */
function isComposite<Kind extends Composite['kind']>(
  value: Value,
  kind: Kind,
): value is Extract<Composite, { kind: Kind }> {
  return value !== null && typeof value === 'object' && value.kind === kind;
}

/** `value`, a composite of `kind`; refused as a handle or a value of another shape. */
function composite<Kind extends Composite['kind']>(
  value: Value,
  kind: Kind,
): Extract<Composite, { kind: Kind }> {
  if (isComposite(value, kind)) {
    return value;
  }
  const what = value !== null && typeof value === 'object' ? value.kind : typeof value;
  throw new Unconvertible(
    what === 'handle' ? 'a shared value' : `a ${what} where a ${kind} was expected`,
  );
}
