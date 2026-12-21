/**
 * Trait objects (§8.2): a value of an `any` type is the variant of that type's enum holding it, one
 * variant per type converted into it (tables/type-table/index.ts), and what uses it through its
 * traits switches over every variant, calling the function each type meets the trait with. A call
 * on a union through a trait its members meet (§8.2) switches over the union's variants alike.
 *
 * - A conversion from a concrete type builds its variant, a literal type's its base's, whose value
 *   it is (§4.3), so a downcast to the base finds it. From another `any` type, whose trait bounds
 *   include the target's or whose variants an `any(X)` pattern's test picked out, it calls an entry
 *   converting variant by variant; from the same `any` type, it is the value itself. From a union,
 *   each member's value converts as a value of that member, so a value of `A | B` inside an `any`
 *   type is an `A` or a `B`.
 * - A dispatch entry takes what the required function takes, its context and receiver first, and
 *   passes its context on to each member's function, rebuilt as a wrapper's is; it is async when
 *   the function gives a future, async or not (§6.4), awaiting the call it makes, so what a member
 *   gives converts as the value of the future the call gives. On a union, a member with one value
 *   (a literal, `none`) holds nothing, so its function gets that value; on the one type a union
 *   collapsed into, it calls that type's function. A plain witness's static call through an async
 *   requirement runs through a wrapper instead (calls/fitted-calls.ts), as a value of it does.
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
import type { TypeReference } from '../../../definition/tables/types.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { SignatureParameter } from '../../checker/check.ts';
import type { ResolvedCall } from '../../checker/surface/calls/resolved-call.ts';
import { memberWitness } from '../../checker/surface/calls/witness-closing/index.ts';
import type { ContextParameter } from '../../checker/surface/declared/parameters.ts';
import { markOfFunction } from '../../checker/types/marks/function-marks.ts';
import { awaitedOf, outcomeOf } from '../../checker/types/type/functions/futures.ts';
import type { AnyType, Type } from '../../checker/types/type/index.ts';
import { soleTraitBound } from '../../checker/types/type/index.ts';
import { isLiteralOrNone } from '../../checker/types/type/literals.ts';
import { isPrimitive } from '../../checker/types/type/primitives.ts';
import { isMethod } from '../../syntax/declarations/function-roles.ts';
import {
  closeWitness,
  type Dispatch,
  dispatchSubstitution,
  resultOfCall,
} from '../calls/closed-calls.ts';
import type { ContextGiven } from '../calls/contexts.ts';
import { emitWitnessCall } from '../calls/fitted-calls.ts';
import type { Lowering, TypedValue } from '../context.ts';
import { fittedIn } from '../functions/fits/index.ts';
import { contextPassedOn } from '../functions/fits/wrapping.ts';
import { entryModeOf } from '../functions/modes.ts';
import type { EntryOf } from '../tables/entries.ts';
import { entryOrdered, entryTakenApart, parameterTypeOf } from '../tables/entry-parameters.ts';
import { tableKey } from '../tables/keys/names.ts';
import type { TypeTable } from '../tables/type-table/index.ts';
import { convertedIntoAny } from '../values/into-any.ts';
import { heldAt, heldStep, heldVariants } from '../values/members/holdings.ts';
import { outOfUnion } from '../values/members/index.ts';
import { readMetField } from '../values/required-fields.ts';
import { SynthesizedCode } from './index.ts';
import { traitSite } from './sites.ts';

/**
 * The entry calling `dispatch`'s function for each type the value it is called on may have, as the
 * value is laid out (`(Int - 0) | String` switches over an `Int | String`, Rule 6); a receiver
 * taken by `&` is passed on by `&` into the variant's value, which the call changes there.
 */
export function dispatchEntry(lowering: Lowering, dispatch: Dispatch): FunctionDefinition {
  const { checker, tables } = lowering;
  const { on, required } = dispatch;
  const substitution = dispatchSubstitution(checker, dispatch);
  const parameters = tables.declared.parametersOf(required, substitution);
  const references = parameters.map((parameter) => parameter.passing.kind === 'reference');
  const concrete = (type: Type) => tables.declared.concreteIn(substitution, type);
  const laidOut = concrete(on);
  // What a member gives converts as what its future gives, so a future is awaited, whatever the
  // head: its written result is asked, and its instance makes what it awaits concrete after.
  const written = tables.declared.writtenSignatureOf(required).result;
  const awaited = awaitedOf(checker, written);
  const givesFuture = awaited !== undefined;
  const result = concrete(awaited?.value ?? written);
  const kindOfDispatch = concrete(awaited?.mode ?? markOfFunction(checker, required));
  const context = tables.declared.contextParameterOf(required, substitution);
  const code = new SynthesizedCode(lowering, required.name.span, {
    parameters: dispatchTaking(tables.types, { parameters, context, receiver: laidOut }),
    result: tables.types.reference(result),
    mode: entryModeOf(givesFuture, kindOfDispatch),
  });
  const taken = entryTakenApart([...code.parameters.keys()], context !== undefined);
  const [receiverAt] = taken.written;
  const receiver = receiverAt === undefined ? undefined : code.parameters[receiverAt];
  if (receiverAt === undefined || receiver === undefined) {
    return unreachable(`'${required.name.text}' is called through any without its receiver.`);
  }
  // Each member's function is called on the entry's behalf, so it is given the entry's context.
  const passedContext = contextPassedOn(
    code,
    taken.context === undefined ? undefined : code.parameters[taken.context],
    context?.type,
  );
  // A receiver by `&` is switched on by the value it refers to.
  const switched = references[0] === true ? loaded(code, receiver, laidOut) : receiver;
  switchOverMembers(code, laidOut, switched, (type, variant) => {
    const at = { on: laidOut, type, variant, references, receiverAt };
    const self = memberReceiver(code, switched, at);
    const given = memberCalled(lowering, code, {
      dispatch,
      type,
      self,
      parameters,
      givesFuture,
      passed: taken.written.slice(1),
      context: passedContext,
    });
    code.return(fittedIn(code, given, result, code.span));
  });
  const header = tables.headerAt(
    dispatchName(checker, dispatch),
    checker.moduleOf(required),
    required.name.span,
  );
  return code.entry(header);
}

/**
 * What a dispatch entry takes, in its entry's order: the required function's `context` where it
 * takes one, and its `parameters`, the receiver as the value it switches on is laid out.
 */
function dispatchTaking(
  types: TypeTable,
  {
    parameters,
    context,
    receiver,
  }: {
    readonly parameters: readonly SignatureParameter[];
    readonly context: ContextParameter | undefined;
    readonly receiver: Type;
  },
): readonly TypeReference[] {
  const written = parameters.map(({ type, passing }, index) =>
    parameterTypeOf(types, { type: index === 0 ? receiver : type, passing }),
  );
  return entryOrdered(written, context && parameterTypeOf(types, context));
}

/** The name of `dispatch`'s entry: the `any` type's, its function's, and its type arguments. */
function dispatchName(checker: Lowering['checker'], { on, required, typeArguments }: Dispatch) {
  const generic = typeArguments.map((type) => tableKey(checker, type));
  return `${tableKey(checker, on)}.${required.name.text}${generic.length === 0 ? '' : `<${generic.join(', ')}>`}`;
}

/**
 * What `type`'s function meeting `dispatch`'s gives, called on `self`, a value of it: what the call
 * through `any` passes fitted into what the witness takes (calls/fitted-calls.ts), whichever
 * instantiation `type` meets the trait at, as what it gives is fitted into what the call gives.
 * A receiver is fitted too, as a call naming the witness fits it: a `Never` argument gives the
 * witness's type parameter nothing (§8.1), so `Group<Never>` may meet `Gives<Int>` through the
 * `give<Int>` taking a `Group<Int>`, laid out apart where it holds an `any` type. A
 * future it gives is awaited, since what a member gives converts as the value of the future the
 * call gives (proposal 22, Rule 1): converted here and not by calls/fitted-calls.ts, since the
 * await sits between the call and its conversion, and a plain witness's value is that future's,
 * already resolved.
 */
function memberCalled(
  lowering: Lowering,
  code: SynthesizedCode,
  { dispatch, type, self, parameters, givesFuture, passed, context }: MemberCall,
): TypedValue {
  const { checker } = lowering;
  const receives = isMethod(dispatch.required);
  const passedAs = parameters.map((parameter, index) =>
    receives && index === 0 ? type : parameter.type,
  );
  const closed = closeWitness(dispatchWitness(lowering, dispatch, type), dispatch, checker);
  const others = passed.map((position) => code.passedOn(position));
  const toEmit = { span: code.span, call: closed, arguments: [self, ...others], context };
  const call = emitWitnessCall(code, toEmit, passedAs);
  const gives = resultOfCall(lowering, closed);
  const awaits = givesFuture && awaitedOf(checker, gives) !== undefined;
  const register = awaits ? code.await(call, gives) : call;
  return { register, type: awaits ? outcomeOf(checker, gives) : gives };
}

/**
 * A member's call in a dispatch entry: on `self`, a value of `type`, taking `parameters`, the rest
 * passed on from the entry's parameters at `passed`, its context built as `context` gives, the
 * entry async where the required function gives a future (`givesFuture`).
 */
interface MemberCall {
  readonly dispatch: Dispatch;
  readonly type: Type;
  readonly self: Register | Argument;
  readonly parameters: readonly SignatureParameter[];
  readonly givesFuture: boolean;
  readonly passed: readonly number[];
  readonly context: ContextGiven | undefined;
}

/** The call `type`, a member of the `any` type `dispatch` is made through, meets its function with. */
function dispatchWitness(lowering: Lowering, dispatch: Dispatch, type: Type): ResolvedCall {
  const { checker } = lowering;
  return (
    memberWitness(checker, dispatch, type) ??
    unreachable(
      `${tableKey(checker, type)} meets ${tableKey(checker, dispatch.through)} without '${dispatch.required.name.text}'.`,
    )
  );
}

/**
 * The entry converting a value of the `any` type `from` into `to`, variant by variant: each type
 * `to` may hold, all of them where `to`'s trait bounds are among `from`'s; any other is never
 * passed, a test having made sure (an `any(X)` pattern's, members/tests.ts).
 */
export function anyConversionEntry(
  lowering: Lowering,
  from: AnyType,
  to: AnyType,
): FunctionDefinition {
  const { checker, tables } = lowering;
  const [first] = to.traitBounds;
  if (first === undefined) {
    unreachable('An any type takes at least one trait.');
  }
  const site = traitSite(lowering, first.trait);
  const { span } = site;
  const code = new SynthesizedCode(lowering, span, {
    parameters: [tables.types.reference(from)],
    result: tables.types.reference(to),
    mode: 'simple',
  });
  const [value] = code.parameters;
  if (value === undefined) {
    unreachable('A conversion takes the value it converts.');
  }
  const kept = heldVariants(code, from, to);
  switchOverMembers(code, from, value, (type, variant) => {
    if (!kept.includes(variant)) {
      code.code.emit({ kind: 'unreachable', span: code.span });
      return;
    }
    const held = heldAt(code, value, { variant, held: type }, code.span);
    code.return(convertedIntoAny(code, { value: held, from: type, to }, span));
  });
  const name = `${tableKey(checker, from)} as ${tableKey(checker, to)}`;
  return code.entry(tables.headerAt(name, site.module, span));
}

/**
 * The entry reading the field `getter` is, which the one trait of `through` requires, from a value
 * of `on`: each member's stored field, or its getter's call (§8.2).
 */
export function anyFieldEntry(
  lowering: Lowering,
  { on, through, getter, result }: Omit<EntryOf<'anyField'>, 'kind'>,
): FunctionDefinition {
  const { checker, tables } = lowering;
  const { trait } = soleTraitBound(through);
  const { name } = getter;
  const site = traitSite(lowering, trait);
  // A converted trait's getter is written nowhere, so its read stands where the trait does.
  const span = getter.declaration?.name.span ?? site.span;
  const code = new SynthesizedCode(lowering, span, {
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
    const meeting = checker.traitObjects.memberFieldMeeting(through, type, getter);
    code.return(readMetField(code, { value: member, result }, meeting, code.span));
  });
  const entryName = `${tableKey(checker, on)}.${name}`;
  return code.entry(tables.headerAt(entryName, site.module, span));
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
    receiverAt,
  }: {
    readonly on: Type;
    readonly type: Type;
    readonly variant: number;
    readonly references: readonly boolean[];
    readonly receiverAt: number;
  },
): Register | Argument {
  const byReference = references[0] === true;
  if (on.kind === 'union' && isLiteralOrNone(type)) {
    const value = outOfUnion(code, { register: receiver, type: on }, type, code.span);
    return byReference ? code.inCell(value, type) : value;
  }
  if (on.kind !== 'any' && on.kind !== 'union') {
    return code.passedOn(receiverAt);
  }
  return byReference
    ? code.passedOn(receiverAt, [heldStep(variant)], type)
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
