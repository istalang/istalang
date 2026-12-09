/**
 * What a function's flows read of one of its type parameters (surface/flow/flow-ir.ts), which
 * lowering writes its code from alone (parameter-reads.ts). Every kind of operation, part, test
 * and exit has an entry of its own in a table exhaustive by type, so a kind added to the flow IR
 * doesn't compile until it is decided whether it asks which type a value is of.
 *
 * - Every value's type is read where its flow lists it; what an operation adds is the types it takes
 *   apart by: a part's step, a test, a variant built, a conversion of parts.
 * - A conversion of parts naming the parameter reads it whatever it converts through: lowering
 *   derives the rebuild from the two types each instantiation makes (lowering/functions/fits/),
 *   which a stand-in would lay out otherwise; so does `==` between a side naming it and one that
 *   doesn't, which each instantiation may fit one into the other's type.
 * - Calls, waits included, are read where they are reached (rules/reach/index.ts), never here.
 * - A `transient` variable, one per instance (§7.1), reads every parameter.
 */

import {
  type Handlers,
  type HandlersBy,
  handlerBy,
  handlerOf,
} from '../../../../foundation/structures/kind-table.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import { isKeyedFit } from '../../surface/body/checked-fit.ts';
import type {
  BranchTest,
  Computation,
  Exit,
  FlowFunction,
  Made,
  Operation,
  Part,
  ValueId,
} from '../../surface/flow/flow-ir.ts';
import type { ParameterRead } from '../../surface/parameter-reads.ts';
import type { PartStep } from '../../surface/patterns/checked-steps.ts';
import type { TypeTest } from '../../surface/patterns/checked-tests.ts';
import { isExact } from '../../types/fitting/fit/index.ts';
import type { Type } from '../../types/type/index.ts';

/** The parameter a walk reads for, and how it reads a type of it. */
export interface Reading {
  readonly parameter: TypeBinder;
  /** The reads of the parameter by the layout of `type`, at `at` (type-reads.ts). */
  readonly laidOut: (type: Type, at: NodeOf<string>) => readonly ParameterRead[];
  /** Whether `type` names the parameter at all. */
  readonly mentions: (type: Type) => boolean;
}

/** A reading of one flow, at the node an operation or test runs for: its values' types too. */
interface FlowReading extends Reading {
  readonly at: NodeOf<string>;
  readonly typeOf: (value: ValueId) => Type | undefined;
  readonly valueSite: (value: ValueId) => NodeOf<string>;
}

type Reads = readonly ParameterRead[];

const none: Reads = [];

/** What `flow`, and every closure it makes, reads of `reading`'s parameter. */
export function flowReads(reading: Reading, flow: FlowFunction): Reads {
  const typeOf = (value: ValueId) => flow.values[value]?.type;
  const valueSite = (value: ValueId) => {
    const flowValue = flow.values[value];
    if (flowValue === undefined) {
      return unreachable(`A flow names a value ${String(value)} it doesn't hold.`);
    }
    return flowValue.kind === 'temporary' ? flowValue.site : flowValue.entity.name;
  };
  const at = (site: NodeOf<string>): FlowReading => ({ ...reading, at: site, typeOf, valueSite });
  return [
    ...flow.values.flatMap((value, id) =>
      value.type === undefined ? none : reading.laidOut(value.type, valueSite(id)),
    ),
    ...flow.blocks.flatMap(({ operations: run, exit }) => [
      ...handlerOf(exits, exit)(at(flow.root), exit),
      ...run.flatMap((operation) =>
        handlerBy('op', operations, operation)(at(operation.site), operation),
      ),
    ]),
  ];
}

const operations: HandlersBy<'op', FlowReading, Operation, [], Reads> = {
  compute: (reading, { computation, into, operands }) =>
    handlerOf(computations, computation)(reading, computation, into, operands),
  make: (reading, { made }) => handlerOf(makes, made)(reading, made),
  copy: (reading, { fit, from, into }) =>
    fit === undefined ||
    isKeyedFit(fit) ||
    isExact(fit) ||
    !(valueNamed(reading, from) || valueNamed(reading, into))
      ? none
      : [{ kind: 'conversion', at: reading.at }],
  read: (reading, { part }) => partReads(reading, part, reading.at),
  write: (reading, { place }) =>
    place.path.flatMap(({ part, site }) => partReads(reading, part, site)),
  call: () => none,
  callValue: () => none,
  suspend: () => none,
  release: () => none,
  unknown: () => none,
};

const computations: Handlers<
  FlowReading,
  Computation,
  [into: ValueId, operands: readonly ValueId[]],
  Reads
> = {
  constant: () => none,
  // A side naming the parameter against one that doesn't, as `t == 5`, is fitted into the other's
  // type where an instantiation fits it (lowering/flow/operations.ts `comparedAlike`).
  equal: (reading, _, _into, [left, right]) =>
    left === undefined ||
    right === undefined ||
    valueNamed(reading, left) === valueNamed(reading, right)
      ? none
      : [{ kind: 'conversion', at: reading.at }],
  not: () => none,
  order: () => none,
  // The one value its type holds: a literal per instantiation.
  typeValue: (reading, _, into) =>
    valueNamed(reading, into) ? [{ kind: 'typeValue', at: reading.at }] : none,
};

const makes: Handlers<FlowReading, Made, [], Reads> = {
  struct: () => none,
  handle: () => none,
  tuple: () => none,
  array: () => none,
  map: () => none,
  variant: (reading, { type }) => reading.laidOut(type, reading.at),
  closure: (reading, made) => flowReads(reading, made.function),
  function: () => none,
};

/** Whether the type of `value` names the parameter. */
function valueNamed(reading: FlowReading, value: ValueId): boolean {
  const type = reading.typeOf(value);
  return type !== undefined && reading.mentions(type);
}

/** A read as `kind`, at `at`, of the first of `types` naming the parameter, if one does. */
function typeRead(
  reading: Reading,
  kind: 'member' | 'test' | 'field',
  types: readonly (Type | undefined)[],
  at: NodeOf<string>,
): Reads {
  const type = types.find((each) => each !== undefined && reading.mentions(each));
  return type === undefined ? none : [{ kind, at, type }];
}

const parts: Handlers<Reading, Part, [at: NodeOf<string>], Reads> = {
  step: (reading, { step }, at) =>
    typeof step === 'number' ? none : handlerOf(steps, step)(reading, step, at),
  required: (reading, { on }, at) => typeRead(reading, 'field', [on], at),
  behind: () => none,
  // Read only after a `present` test on the same value (flow/build/expressions/chains.ts
  // `presentOr`), which already reads a parameter it names.
  inside: () => none,
  given: () => none,
  keyed: () => none,
  item: () => none,
};

function partReads(reading: Reading, part: Part, at: NodeOf<string>): Reads {
  return handlerOf(parts, part)(reading, part, at);
}

const steps: Handlers<Reading, Exclude<PartStep, number>, [at: NodeOf<string>], Reads> = {
  member: (reading, { union, member }, at) => typeRead(reading, 'member', [union, member], at),
  downcast: (reading, { to }, at) => typeRead(reading, 'test', [to], at),
  variantField: (reading, { type }, at) => reading.laidOut(type, at),
  field: (reading, { of }, at) => reading.laidOut(of, at),
  fieldRest: (reading, { from, to }, at) => typeRead(reading, 'field', [from, to], at),
  length: () => none,
  item: () => none,
  rest: () => none,
};

const exits: Handlers<FlowReading, Exit, [], Reads> = {
  goto: () => none,
  branch: (reading, { test }) => handlerOf(tests, test)(reading, test),
  return: () => none,
  stop: () => none,
};

const tests: Handlers<FlowReading, BranchTest, [], Reads> = {
  condition: () => none,
  // Whether a value is `none` depends on the type an instance gives it (`T ?? x` at `T = Int?`).
  present: (reading, { value }) =>
    typeRead(reading, 'member', [reading.typeOf(value)], reading.valueSite(value)),
  is: (reading, { value, test }) =>
    handlerOf(typeTests, test)(reading, test, reading.valueSite(value)),
  fieldPass: () => none,
  select: () => none,
  transient: (reading, { variable }) => [{ kind: 'perInstance', at: reading.valueSite(variable) }],
  unknown: () => none,
};

/** What a test tells values apart by, where a type naming the parameter does. */
const typeTests: Handlers<Reading, TypeTest, [at: NodeOf<string>], Reads> = {
  variant: () => none,
  downcast: (reading, { to }, at) => typeRead(reading, 'test', [to], at),
  member: (reading, { union, members }, at) => typeRead(reading, 'member', [union, ...members], at),
};
