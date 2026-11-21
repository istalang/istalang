/**
 * Trait objects (§8.2): a value of an `any` type is the variant of that type's enum holding it,
 * one variant per type converted into it (type-table.ts), and what uses it through its traits
 * switches over every variant, calling the function each type meets the trait with. A call on a
 * union through a trait its members meet (§8.2) switches over the union's variants alike.
 *
 * - A conversion from a concrete type builds its variant, a literal type's its base's, whose value
 *   it is (§4.3), so a downcast to the base finds it. From another `any` type, whose constraints
 *   include the target's, it calls an entry converting variant by variant; from the same `any`
 *   type, it is the value itself. From a union, each member's value converts as a value of that
 *   member, so a value of `A | B` inside an `any` type is an `A` or a `B`.
 * - A dispatch entry takes what the required function takes, its receiver first, and is async when
 *   the function gives a future, async or not (§6.4), awaiting the call it makes, so what a member
 *   gives converts as the value of the future the call gives. On a union, a member with one value
 *   (a literal, `none`) holds nothing, so its function gets that value; on the one type a union
 *   collapsed into, it calls that type's function.
 * - A member meeting another instantiation of the trait, which the trait's variance lets stand for
 *   the `any` type's (checker/resolution/conformance/met-instantiations/index.ts), is called
 *   through that instantiation's witnesses: what the call through `any` gives each converted into
 *   what the function takes, and what it gives into what the call through `any` gives, as the
 *   checker fits them; a field it holds is read converted alike. A `&` never converts, and the
 *   variance it makes is none, so it is passed on as it is.
 * - A field a member stores none of is read by calling the getter meeting it (§8.2).
 * - Every entry switching over an `any` type's variants is a closing entry (../tables/tables.ts):
 *   written once lowering reached every type converted so far, and again when it reaches another.
 */

import type { Argument } from '../../../definition/instructions/calls.ts';
import type { Register } from '../../../definition/operands.ts';
import type { FunctionDefinition } from '../../../definition/tables/functions.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { sameConstraint } from '../../checker/types/identity/identity.ts';
import { kindOfFunction } from '../../checker/types/marks/function-kinds.ts';
import { constraintOn } from '../../checker/types/parts/substitution.ts';
import { constraintText, typeText } from '../../checker/types/text/type-text.ts';
import type { AnyType, Constraint, Type } from '../../checker/types/type/index.ts';
import { hasOneValue, isPrimitive } from '../../checker/types/type/primitives.ts';
import { awaitedOf } from '../../checker/types/type/well-known.ts';
import {
  closeWitness,
  type Dispatch,
  dispatchSubstitution,
  resultOfCall,
} from '../calls/closed-calls.ts';
import type { Lowering } from '../context.ts';
import type { LoweringChecker } from '../declared-types.ts';
import { fittedArguments, fittedIn, fittedResult } from '../functions/fits/index.ts';
import { codeModeOf } from '../functions/modes.ts';
import type { EntryOf } from '../tables/entries.ts';
import { tableKey } from '../tables/names.ts';
import { parameterTypeOf } from '../tables/parameter-types.ts';
import { convertedIntoAny } from '../values/into-any.ts';
import { heldAt, heldStep } from '../values/members/holdings.ts';
import { outOfUnion } from '../values/members/index.ts';
import { readRequiredField } from '../values/required-fields.ts';
import { SynthesizedCode } from './index.ts';

/**
 * The entry calling `dispatch`'s function for each type the value it is called on may have; a
 * receiver taken by `&` is passed on by `&` into the variant's value, which the call changes there.
 */
export function dispatchEntry(lowering: Lowering, dispatch: Dispatch): FunctionDefinition {
  const { checker, tables } = lowering;
  const { on, through, constraint, member, required } = dispatch;
  const substitution = dispatchSubstitution(checker, dispatch);
  const parameters = tables.declared.parametersOf(required, substitution);
  const references = parameters.map((parameter) => parameter.reference);
  const concrete = (type: Type) => tables.declared.concreteIn(substitution, type);
  // What a member gives converts as what its future gives, so a future is awaited, whatever the
  // head: its written result is asked, and its instance makes what it awaits concrete after.
  const written = tables.declared.writtenSignatureOf(required).result;
  const awaited = awaitedOf(checker, written);
  const givesFuture = awaited !== undefined;
  const kindOfDispatch = concrete(awaited?.mode ?? kindOfFunction(checker, required));
  const code = new SynthesizedCode(lowering, required.name.span, {
    parameters: parameters.map((parameter, index) =>
      parameterTypeOf(tables.types, {
        type: index === 0 ? on : parameter.type,
        reference: parameter.reference,
      }),
    ),
    result: tables.types.reference(concrete(awaited?.value ?? written)),
    mode: codeModeOf(givesFuture, kindOfDispatch),
  });
  const [receiver] = code.parameters;
  if (receiver === undefined) {
    unreachable(`'${required.name.text}' is called through any without its receiver.`);
  }
  // A receiver by `&` is switched on by the value it refers to.
  const switched = references[0] === true ? loaded(code, receiver, on) : receiver;
  switchOverMembers(code, on, switched, (type, variant) => {
    const witness = checker.traitObjects.memberWitnesses(through, constraint, type)?.[member];
    if (witness === undefined) {
      unreachable(
        `${tableKey(checker, type)} meets ${tableKey(checker, through)} without '${required.name.text}'.`,
      );
    }
    const signatures = checker.traitObjects.memberSignatures(through, constraint, type, dispatch);
    const passed = fittedArguments(
      code,
      { called: signatures?.called, met: signatures?.met },
      code.span,
      1,
    );
    const self = memberReceiver(code, switched, { on, type, variant, references });
    const closed = closeWitness(witness, dispatch, checker);
    const call = code.call(closed, [self, ...passed]);
    const given = givesFuture ? code.await(call, resultOfCall(lowering, closed)) : call;
    code.return(
      signatures === undefined ? given : fittedResult(code, given, signatures, code.span),
    );
  });
  const generic = dispatch.typeArguments.map((type) => tableKey(checker, type));
  const name = `${tableKey(checker, on)}.${required.name.text}${generic.length === 0 ? '' : `<${generic.join(', ')}>`}`;
  const header = tables.headerAt(name, checker.moduleOf(required), required.name.span);
  return code.entry(header);
}

/** The entry converting a value of the `any` type `from` into `to`, whose constraints it has. */
export function anyConversionEntry(
  lowering: Lowering,
  from: AnyType,
  to: AnyType,
): FunctionDefinition {
  const { checker, tables } = lowering;
  const [first] = to.constraints;
  if (first === undefined) {
    unreachable('An any type takes at least one trait.');
  }
  const { span } = first.trait.name;
  const code = new SynthesizedCode(lowering, span, {
    parameters: [tables.types.reference(from)],
    result: tables.types.reference(to),
    mode: 'simple',
  });
  const [value] = code.parameters;
  if (value === undefined) {
    unreachable('A conversion takes the value it converts.');
  }
  switchOverMembers(code, from, value, (type, variant) => {
    const held = heldAt(code, value, { variant, held: type }, code.span);
    code.return(convertedIntoAny(code, { value: held, from: type, to }, span));
  });
  const name = `${tableKey(checker, from)} as ${tableKey(checker, to)}`;
  return code.entry(tables.headerAt(name, checker.moduleOf(first.trait), span));
}

/**
 * Which of `on`'s constraints `constraint` is, its `Self` as `on`: found by the constraint itself,
 * never by its trait, since an `any` type met from two holds one trait twice
 * (`any(Conv<Int>) & any(Conv<String>)`).
 */
export function constraintIndexOf(
  checker: Pick<LoweringChecker, 'typeRules'>,
  on: AnyType,
  constraint: Constraint,
): number {
  const index = on.constraints.findIndex((each) =>
    sameConstraint(constraintOn(each, on, checker.typeRules), constraint),
  );
  return index === -1
    ? unreachable(`${typeText(on)} has no constraint ${constraintText(constraint)}.`)
    : index;
}

/**
 * The entry reading `field`, which `on`'s `constraint`-th constraint requires, from a value of
 * `on`: each member's stored field, or its getter's call (§8.2).
 */
export function anyFieldEntry(
  lowering: Lowering,
  { on, constraint, field, result }: Omit<EntryOf<'anyField'>, 'kind'>,
): FunctionDefinition {
  const { checker, tables } = lowering;
  const { trait } =
    on.constraints[constraint] ?? unreachable(`${typeText(on)} has no constraint ${constraint}.`);
  const code = new SynthesizedCode(lowering, field.name.span, {
    parameters: [tables.types.reference(on)],
    result: tables.types.reference(result),
    mode: 'simple',
  });
  const [value] = code.parameters;
  if (value === undefined) {
    unreachable('A field read takes the value it reads.');
  }
  switchOverMembers(code, on, value, (type, variant) => {
    const member = {
      register: heldAt(code, value, { variant, held: type }, code.span),
      type,
    };
    const witnesses = () => checker.traitObjects.memberWitnesses(on, constraint, type);
    const types = checker.traitObjects.memberFieldTypes(on, constraint, type, field);
    const read = { value: member, field, result: types?.met ?? result };
    const held = readRequiredField(code, read, witnesses, code.span);
    code.return(
      types === undefined
        ? held
        : fittedIn(code, { register: held, type: types.met }, types.called, code.span),
    );
  });
  const name = `${tableKey(checker, on)}.${field.name.text}`;
  return code.entry(tables.headerAt(name, checker.moduleOf(trait), field.name.span));
}

/**
 * The receiver a dispatch on `receiver`, a value of `on`, passes the function of its member `type`,
 * as the function takes it, by value or by `&` (`references`): the value inside the variant, a
 * union member's one value, or the value itself when `on` is one type a union collapsed into.
 */
function memberReceiver(
  code: SynthesizedCode,
  receiver: Register,
  {
    on,
    type,
    variant,
    references,
  }: {
    readonly on: Type;
    readonly type: Type;
    readonly variant: number;
    readonly references: readonly boolean[];
  },
): Register | Argument {
  const byReference = references[0] === true;
  if (on.kind === 'union' && hasOneValue(type)) {
    const value = outOfUnion(code, { register: receiver, type: on }, type, code.span);
    return byReference ? code.inCell(value, type) : value;
  }
  if (on.kind !== 'any' && on.kind !== 'union') {
    return code.passedOn(0);
  }
  return byReference
    ? code.passedOn(0, [heldStep(variant)], type)
    : heldAt(code, receiver, { variant, held: type }, code.span);
}

/**
 * Switches on the variant of the enum `on` is, an `any` type's or a union's, in `value`, writing
 * what each does with the type its variant holds, an `any` type's a base already; on `Never`, the
 * union of no members, whose value never exists, nothing runs; on any other type, the one type a
 * union collapsed into, writes it once.
 */
function switchOverMembers(
  code: SynthesizedCode,
  on: Type,
  value: Register,
  write: (type: Type, variant: number) => void,
): void {
  const { types } = code.tables;
  if (isPrimitive(on, 'Never')) {
    code.code.emit({ kind: 'unreachable', span: code.span });
    return;
  }
  if (on.kind !== 'any' && on.kind !== 'union') {
    write(on, 0);
    return;
  }
  const members = on.kind === 'any' ? types.anyMembers(on) : types.unionMembers(on);
  const cases = members.map((type) => ({ type, label: code.code.newLabel() }));
  code.code.switch(
    value,
    cases.map(({ label }) => label),
    code.span,
  );
  for (const [variant, { type, label }] of cases.entries()) {
    code.code.place(label);
    write(type, variant);
  }
}

/** Borrows the value of `type` the reference in `reference` refers to. */
function loaded(code: SynthesizedCode, reference: Register, type: Type): Register {
  const dst = code.code.borrow(code.typed(type));
  code.code.emit({
    kind: 'load',
    span: code.span,
    dst,
    place: { root: { kind: 'reference', register: reference }, path: [] },
  });
  return dst;
}
