/**
 * The variables an entry declares before its body runs, in its frame's layout order (frames.ts;
 * docs/arch/definition.md, "Frames"): the parameters, its hidden `__context` first
 * (tables/entry-parameters.ts), each in a register of its own and a
 * pack's elements in one each (packs.ts), then the captures; then, in order, each parameter the
 * call may leave out, computed from its default (§6.1) where it did, then a nested function's own
 * name, then each pack's tuple. A pattern's names are its flow's
 * to take apart.
 *
 * - **Parameters and captures are borrowed** (§6.1: a by-value parameter is immutable): the call
 *   and the closure hold them. A `&` parameter's register holds a reference to the caller's place.
 * - **A `mut` or `esc` parameter is owned** (owned-parameters.ts): its register owns what the call
 *   handed over, which its changes write and it may keep.
 * - **A parameter a call may leave out** is the callee's own (the prologue): its variable owns a
 *   copy of what the call gave, or the value its default computes, so it is owned on every path.
 * - Defaults are part of the function, computed at the start of each call leaving them out, in the
 *   function's scope and before its body, never waiting. A default is its flow, as the defaults
 *   were checked apart from the body (`inDefaults`), written inline: it sees the parameters before
 *   it. An array's rest parameter a function value of a shorter type leaves out is empty (§6.4).
 *   Once it has given its value it lets go of what it made, as a statement does, but what its
 *   `hold`s keep for the function (flow/writer.ts).
 */

import type { Register } from '../../../definition/operands.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { NestedParameter } from '../../checker/check.ts';
import { codeParameters, ownsParameter } from '../../checker/surface/declared/parameters.ts';
import type { Type } from '../../checker/types/type/index.ts';
import type { Identifier } from '../../syntax/tree/node.ts';
import { packElements } from '../calls/packs.ts';
import type { FunctionContext } from '../context.ts';
import { declareRegister } from '../flow/value-keys.ts';
import { concreteType, variableType, writeCell } from '../flow/variables.ts';
import { writeFlow } from '../flow/writer.ts';
import { entryOrdered, parameterTypeOf } from '../tables/entry-parameters.ts';
import type { BodyOwner } from '../tables/instances/index.ts';
import { tupleOf } from '../values/struct-values.ts';
import type { KeptMeaning } from './code/keep-keys.ts';
import type { WrittenInstruction } from './code/written-code.ts';
import type { Frame } from './frames.ts';

/** What declaring a frame's variables reads: the entry's context, its frame and what owns it. */
export interface EntryContext extends FunctionContext {
  readonly frame: Frame;
  readonly owner: BodyOwner;
  /** This context reading the function's defaults, as checked apart from its body. */
  readonly inDefaults: () => FunctionContext;
}

/** A parameter of a frame, with the element types it takes as parameters when it is a pack's. */
export interface FrameSlot {
  readonly parameter: NestedParameter;
  readonly elements: readonly Type[] | undefined;
}

/** A parameter of the entry as the Definition lists it: whether a call may leave it out. */
export interface EntryParameter {
  readonly register: Register;
  readonly hasDefault: boolean;
}

/**
 * The frame's parameters, its written ones then its context, a pack's with the element types it
 * takes as parameters (packs.ts).
 */
export function frameSlots(context: EntryContext): readonly FrameSlot[] {
  return codeParameters(context.frame.parameters, context.frame.context).map((parameter) => ({
    parameter,
    elements:
      parameter.rest?.kind === 'pack'
        ? packElements(concreteType(context, parameter.type))
        : undefined,
  }));
}

/**
 * Declares the frame's variables, `slots` being its parameters, running its prologue: the
 * parameters as the Definition lists them, the register each variable has, a pack's its tuple, and
 * each of them that is a cell a captured `mut` parameter moved into, with the type of its value.
 */
export function declareFrame(
  context: EntryContext,
  slots: readonly FrameSlot[],
): {
  readonly listed: readonly EntryParameter[];
  readonly values: readonly Register[];
  readonly cells: ReadonlyMap<Register, Type>;
} {
  const { code, tables } = context;
  const packs: { readonly position: number; readonly elements: Register[] }[] = [];
  const arguments_: (Register | undefined)[] = [];
  // An entry's parameters are its first registers, so they are allocated in its order.
  const numbered = slots.map((slot, position) => ({ ...slot, position }));
  // The slots are the written parameters, then the context where the frame takes one.
  const written = context.frame.parameters.length;
  const inOrder = entryOrdered(numbered.slice(0, written), numbered[written]);
  const listed = inOrder.flatMap(({ parameter, elements: types, position }) => {
    if (types !== undefined) {
      const packed = types.map((type, element) => {
        const register = code.borrow(tables.types.reference(type));
        code.keys.name(register, () =>
          context.keyOf(givenAt(parameter, position, `.${String(element)}`)),
        );
        return register;
      });
      packs.push({ position, elements: packed });
      return packed.map((element) => ({ register: element, hasDefault: false }));
    }
    const arriving = parameterType(context, parameter);
    const register = ownsParameter(parameter) ? code.allocate(arriving) : code.borrow(arriving);
    code.keys.name(register, () => context.keyOf(givenAt(parameter, position)));
    arguments_[position] = register;
    return [{ register, hasDefault: mayBeLeftOut(parameter) }];
  });
  for (const { entity, type } of context.frame.captures) {
    const captured = variableType(context, entity.name, type) ?? unreachable('A capture is typed.');
    const stored = context.body.inCell(entity.name) ? context.checker.cellOf(captured) : captured;
    const register = code.borrow(tables.types.reference(stored));
    declareRegister(
      context,
      { name: entity.name, at: { type: captured }, unwritten: 'capture' },
      register,
    );
  }
  const entered = enterParameters(context, slots, arguments_);
  const values = entered.map(({ variable }) => variable);
  const cells = new Map(
    entered.flatMap(({ variable, inCell }) =>
      inCell === undefined ? [] : [[variable, inCell] as const],
    ),
  );
  const { self } = context.frame;
  if (self !== undefined) {
    const type =
      context.body.declaredTypeOf(self) ?? unreachable(`'${self.text}' was never checked.`);
    declareFilled(context, self, type, (dst) => ({ kind: 'currentClosure', span: self.span, dst }));
  }
  for (const { position, elements } of packs) {
    const { parameter } = slots[position] as FrameSlot;
    const { span } = parameter.node;
    const tuple = tupleOf(context, elements, span);
    declareVariable(context, parameter, tuple);
    values[position] = tuple;
  }
  return { listed, values, cells };
}

/** The type of the register `parameter`'s argument arrives in: a reference for a `&` parameter. */
function parameterType(context: EntryContext, parameter: NestedParameter) {
  return parameterTypeOf(context.tables.types, {
    type: concreteType(context, parameter.type),
    passing: parameter.passing,
  });
}

/**
 * The register `parameter`'s variable lives in: `value` moved into a cell of its own where a
 * closure captures a `mut` parameter, as a captured `let` is (§6.4), else `value`.
 */
function inCellIfCaptured(
  context: EntryContext,
  parameter: NestedParameter,
  value: Register,
): Register {
  const { name, span } = parameter.node;
  const changeable = parameter.passing.kind === 'value' && parameter.passing.mut;
  if (!changeable || name === undefined || !context.body.inCell(name)) {
    return value;
  }
  const { code, tables, checker } = context;
  const type = concreteType(context, parameter.type);
  const cell = code.allocate(tables.types.reference(checker.cellOf(type)));
  writeCell(code, { cell, produced: value, declares: true }, span);
  return cell;
}

/**
 * Declares each parameter of `slots` but a pack's, in order: its argument as it arrived, or, where
 * a call may leave it out, the value it owns, the call's copied or its default computed, each
 * default seeing the parameters before it. The register of each variable, and where it is a cell
 * the value moved into, the value's type.
 */
function enterParameters(
  context: EntryContext,
  slots: readonly FrameSlot[],
  arguments_: readonly (Register | undefined)[],
): { readonly variable: Register; readonly inCell?: Type }[] {
  const owned: Register[] = [];
  for (const [position, { parameter }] of slots.entries()) {
    const argument = arguments_[position];
    if (argument !== undefined) {
      owned[position] = mayBeLeftOut(parameter)
        ? computeLeftOut(context, parameter, { argument, before: owned.slice(0, position) })
        : argument;
    }
  }
  // Defaults read the values before them, so a captured one moves into its cell once all are in.
  return owned.map((value, position) => {
    const { parameter } = slots[position] as FrameSlot;
    const variable = inCellIfCaptured(context, parameter, value);
    declareVariable(context, parameter, variable);
    return variable === value
      ? { variable }
      : { variable, inCell: concreteType(context, parameter.type) };
  });
}

/**
 * The register owning `parameter`'s value: `argument` where the call gave it, taken (a holder of its
 * own where the parameter borrows it), else what its default's flow computes, its parameters those
 * `before` it (flow/writer.ts).
 */
function computeLeftOut(
  context: EntryContext,
  parameter: NestedParameter,
  { argument, before }: { readonly argument: Register; readonly before: readonly Register[] },
): Register {
  const { code, tables } = context;
  const { defaultValue, span } = parameter.node;
  const type = concreteType(context, parameter.type);
  const owned = code.allocate(tables.types.reference(type));
  const given = code.newLabel();
  const done = code.newLabel();
  code.given(argument, given, span);
  if (defaultValue === undefined) {
    code.emit({ kind: 'array', span, dst: owned, elements: [] });
  } else {
    const defaults = context.inDefaults();
    const end = { kind: 'into', into: owned } as const;
    writeFlow(defaults, defaults.tables.declared.flowOf(defaults.body, defaultValue), {
      parameters: before,
      slots: context.frame.parameters,
      end,
    });
  }
  code.jump(done, span);
  code.place(given);
  // An owned parameter takes what its call handed over; a borrowed one, a holder of its own.
  code.emit({ kind: 'move', span, dst: owned, src: code.take(argument, span) });
  code.place(done);
  return owned;
}

/** Makes `register` the variable `parameter`'s name declares, if it has one. */
function declareVariable(
  context: FunctionContext,
  parameter: NestedParameter,
  register: Register,
): void {
  const { name } = parameter.node;
  if (name !== undefined) {
    context.code.pin(register);
    const at = { type: concreteType(context, parameter.type) };
    const unwritten = parameter.node.kind === 'UnwrittenParameter' ? 'parameter' : undefined;
    declareRegister(
      context,
      { name, at, ...(unwritten === undefined ? {} : { unwritten }) },
      register,
    );
  }
}

/** Declares `name`, of `type`, in a borrowed register of its own, which `fill` writes. */
function declareFilled(
  context: FunctionContext,
  name: Identifier,
  type: Type,
  fill: (dst: Register) => WrittenInstruction,
): void {
  const register = context.code.borrow(context.tables.types.reference(type));
  declareRegister(context, { name, at: { type } }, register);
  context.code.emit(fill(register));
}

/**
 * Whether a call may leave `parameter` out, the prologue computing it: one with a default, or an
 * array's rest parameter, empty without its items (§6.1, §6.4).
 */
function mayBeLeftOut(parameter: NestedParameter): boolean {
  return (
    parameter.passing.kind === 'value' &&
    (parameter.node.defaultValue !== undefined || parameter.rest?.kind === 'array')
  );
}

/**
 * What a register a call hands `parameter`, at `position`, in is named by (keep-keys.ts): the
 * parameter as written, or, for one the parser added, its position, which the signature fixes.
 */
function givenAt(parameter: NestedParameter, position: number, part = ''): KeptMeaning {
  return parameter.node.kind === 'UnwrittenParameter'
    ? { role: `given${String(position)}${part}` }
    : { at: parameter.node, role: `given${part}` };
}
