/**
 * What a value kept is a value of (index.ts): a variable's value as one write gave it, or a
 * part of it, named by the steps from the whole. A holder keeping a whole and a part of it, or one
 * part twice, holds the part's node twice, as it does a whole kept twice.
 *
 * - **A step** is a part read at a name the type fixes (a field, a tuple's element, a variant's
 *   field, the value behind a handle or given by a future), an element of an `Array` or a `Map` or
 *   a field a key names, by its key, or `some` part, which nothing names: a part a pattern computes, a field through a
 *   trait, and what a call gives that its argument reaches (`firstOf(rows)`), one of its parts,
 *   never said which. A path ends at `some`.
 * - **A narrowing is no step:** the value inside an optional, a union's member, a downcast are the
 *   value itself.
 * - **Two names clash** where one may be the other or hold it: of one variable's value, with paths
 *   that agree as far as both go; a whole and its part do, two fields don't. Elements clash unless
 *   both keys are constants that differ; `some` part clashes with any. Only values whose types may
 *   share a node do (`Named.type`): `some` part a getter gave, an `Sql`, is none of its `Array`s.
 * - **A write names its place** the same way (`writtenPartOf`): what was read out of the part it
 *   writes is forgotten, and writing a part back where it lies, changed or whole (`g[0].x = 2`
 *   through a type's `op_setIndex`), keeps nothing beside itself (`isPlaceOf`).
 * - **A key read out of a variable** names its element only while the variable holds that value:
 *   written again, the names keyed by it are forgotten, as a variable's own value is, so a loop
 *   keeping `rows[i]` each pass keeps an element of its own each time (`Named.keyedBy`). An item a
 *   cursor gives is some part of what it iterates, apart from that loop's other items.
 *
 * Rejected: naming what a call gives by its summary's input paths. A summary relates a result to a
 * whole input, never to the part it read (`fn xsOf(s: S): s.xs` "aliases s"), so every such result
 * is `some` part, the whole it may be among them.
 */

import type {
  Operation,
  OperationOf,
  Part,
  Place,
  ValueId,
} from '../../../surface/flow/flow-ir.ts';
import type { Type } from '../../../types/type/index.ts';
import { type ResultSource, sourcesOf } from '../../lifetimes/summaries/value-sources.ts';
import type { SummaryAt } from '../blame.ts';
import type { CopyFlow } from '../flow-facts.ts';
import { originOf } from '../flow-values.ts';

/** A step from a value to a part of it (the banner). */
export type NameStep =
  | { readonly kind: 'part'; readonly key: string }
  | { readonly kind: 'element'; readonly constant: string | undefined; readonly key: ValueId }
  /** `key`: the key a type's own `op_index` was called with, which its write back names again. */
  /** `item`: the cursor's call that gave it, one loop's items being apart from each other. */
  | { readonly kind: 'some'; readonly key?: ValueId; readonly item?: ValueId };

/** A variable's value as the write `written` gave it, or the part of it `path` leads to. */
export interface Named {
  readonly variable: ValueId;
  readonly written: string;
  readonly path: readonly NameStep[];
  /** The variables whose values the path's keys were computed from (the banner). */
  readonly keyedBy: readonly ValueId[];
  /** The type of the value named, where checking recorded one. */
  readonly type: Type | undefined;
}

/** What tells two names of exactly one value apart. */
export function nameKey({ variable, written, path }: Named): string {
  return `${variable}@${written}${path.map(stepKey).join('')}`;
}

function stepKey(step: NameStep): string {
  switch (step.kind) {
    case 'part':
      return step.key;
    case 'element':
      return `[${step.constant ?? '?'}]`;
    default:
      return '*';
  }
}

/** Whether `first` and `second` may name one value, or one a value the other holds (the banner). */
export function namesClash(
  first: Named,
  second: Named,
  mayShare: (first: Type, second: Type) => boolean,
): boolean {
  if (first.variable !== second.variable || first.written !== second.written) {
    return false;
  }
  if (first.type !== undefined && second.type !== undefined && !mayShare(first.type, second.type)) {
    return false;
  }
  const shared = Math.min(first.path.length, second.path.length);
  for (let index = 0; index < shared; index += 1) {
    const [one, other] = [first.path[index], second.path[index]];
    if (one === undefined || other === undefined) {
      return true;
    }
    if (one.kind === 'some' || other.kind === 'some') {
      // Two items one loop gave are parts apart: a cursor gives each once.
      return !(
        one.kind === 'some' &&
        other.kind === 'some' &&
        one.item !== undefined &&
        one.item === other.item
      );
    }
    if (!stepsMayMeet(one, other)) {
      return false;
    }
  }
  return true;
}

/** Whether two named steps may lead to one part: alike, or elements not known to differ. */
function stepsMayMeet(
  one: Exclude<NameStep, { kind: 'some' }>,
  other: Exclude<NameStep, { kind: 'some' }>,
): boolean {
  if (one.kind === 'element' && other.kind === 'element') {
    return (
      one.constant === undefined || other.constant === undefined || one.constant === other.constant
    );
  }
  return one.kind === 'part' && other.kind === 'part' && one.key === other.key;
}

/** Whether `path` starts with the steps of `prefix`, each surely the same part. */
export function startsWith(path: readonly NameStep[], prefix: readonly NameStep[]): boolean {
  return (
    prefix.length <= path.length &&
    prefix.every((step, index) => {
      const own = path[index];
      if (own === undefined || step.kind === 'some' || own.kind !== step.kind) {
        return false;
      }
      return step.kind === 'part'
        ? own.kind === 'part' && own.key === step.key
        : own.kind === 'element' && step.constant !== undefined && own.constant === step.constant;
    })
  );
}

/** Some part of what `named` names, never said which: an item of a collection spread. */
export function somePartOf(named: Named): Named {
  return stepped(named, { kind: 'some' }, undefined);
}

/**
 * The part of what `named` names that `step` leads to, of `type`; past `some`, which names every
 * part below, the path stays.
 */
function stepped(
  named: Named,
  step: NameStep,
  type: Type | undefined,
  keyedBy: readonly ValueId[] = [],
): Named {
  const path = named.path.at(-1)?.kind === 'some' ? named.path : [...named.path, step];
  return { ...named, path, type, keyedBy: [...named.keyedBy, ...keyedBy] };
}

/** What naming reads: the flow, and what its calls do. */
interface Reading {
  readonly copy: CopyFlow;
  readonly summaryAt: SummaryAt;
}

/** What naming a value an operation gives reads beside: what each value it reads names. */
interface Naming extends Reading {
  readonly namesOf: (value: ValueId) => readonly Named[];
}

/** A part of a variable's value a write writes: the variable and the steps into it. */
export interface WrittenPart {
  readonly root: ValueId;
  readonly path: readonly NameStep[];
}

/**
 * The part `operation` writes, where it writes one: a write at a place, or the `op_setIndex` call
 * writing an element back, at its place's element of that key.
 */
export function writtenPartOf(reading: Reading, operation: Operation): WrittenPart | undefined {
  if (operation.op === 'write') {
    return { root: operation.place.root, path: placeSteps(reading, operation.place) };
  }
  const [container, key] = operation.op === 'call' ? operation.arguments : [];
  if (
    operation.op !== 'call' ||
    operation.role !== 'write' ||
    container?.kind !== 'place' ||
    key?.kind !== 'value'
  ) {
    return undefined;
  }
  return {
    root: container.place.root,
    path: [...placeSteps(reading, container.place), keyOf(reading, key.value).step],
  };
}

/** The steps `place` takes into its root: `some` from the first part nothing names. */
function placeSteps(reading: Reading, place: Place): readonly NameStep[] {
  const steps: NameStep[] = [];
  for (const { part } of place.path) {
    const step = stepOf(reading, part);
    if (step !== undefined) {
      steps.push(step.step);
      if (step.step.kind === 'some') {
        break;
      }
    }
  }
  return steps;
}

/** Whether `named` is the part `written` writes: the value there before, which the write replaces. */
export function isPlaceOf(named: Named, written: WrittenPart | undefined): boolean {
  return (
    written !== undefined &&
    named.variable === written.root &&
    named.path.length === written.path.length &&
    written.path.every((step, index) => isSameStep(step, named.path[index]))
  );
}

/** Whether two steps surely lead to one part: alike, or read and written by one key. */
function isSameStep(step: NameStep, other: NameStep | undefined): boolean {
  if (other === undefined || step.kind === 'part' || other.kind === 'part') {
    return step.kind === 'part' && other?.kind === 'part' && step.key === other.key;
  }
  const sameConstant =
    step.kind === 'element' &&
    other.kind === 'element' &&
    step.constant !== undefined &&
    step.constant === other.constant;
  return sameConstant || (step.key !== undefined && step.key === other.key);
}

/**
 * What the value `operation` gives names (the banner), of what the values it reads name where it
 * runs: a copy what it copies, a part read a part of its whole; nothing for a value made or
 * computed here. Read where the operation runs, since a variable read later may hold another value.
 */
export function namesGivenBy(naming: Naming, operation: Operation): readonly Named[] {
  switch (operation.op) {
    case 'copy':
      return naming.namesOf(operation.from);
    case 'read': {
      const step = stepOf(naming, operation.part);
      const whole = naming.namesOf(operation.from);
      const type = naming.copy.flow.values[operation.into]?.type;
      return step === undefined
        ? whole
        : whole.map((named) => stepped(named, step.step, type, step.keyedBy));
    }
    case 'call':
      return namesOfResult(naming, operation);
    case 'callValue':
      return namesOfItem(naming, operation);
    default:
      return [];
  }
}

/**
 * What an item a cursor gives names: some part of what its `iterate` was given, apart from the
 * other items of that loop (`item`), so one loop keeps an item of its own each time, while its
 * items clash with the collection's parts kept any other way, another loop's among them.
 */
function namesOfItem(naming: Naming, call: OperationOf<'callValue'>): readonly Named[] {
  const { copy } = naming;
  const cursor = originOf(copy, call.callee);
  const [iterated] = cursor?.op === 'call' && cursor.role === 'iterate' ? cursor.arguments : [];
  const type = copy.flow.values[call.into]?.type;
  return iterated?.kind === 'value'
    ? naming
        .namesOf(iterated.value)
        .map((named) => stepped(named, { kind: 'some', item: call.into }, type))
    : [];
}

/**
 * What a call's result names: an element of its container, or some part of an argument it is, is
 * a part of, or is reached by.
 */
function namesOfResult(naming: Naming, call: OperationOf<'call'>): readonly Named[] {
  const { copy, summaryAt } = naming;
  const type = copy.flow.values[call.into]?.type;
  const element = copy.elementReadBy(call);
  if (element !== undefined) {
    const key = keyOf(naming, element.key);
    return naming.namesOf(element.of).map((named) => stepped(named, key.step, type, key.keyedBy));
  }
  // What a type's own `op_index` gives is some part, read by its key.
  const [, indexKey] = isIndexCall(call) ? call.arguments : [];
  const some: NameStep =
    indexKey?.kind === 'value' ? { kind: 'some', key: indexKey.value } : { kind: 'some' };
  // Which part of an argument a result is, its other arguments may decide: `byId(table, id)`.
  const others = (argument: ValueId) =>
    call.arguments.flatMap((each) =>
      each.kind === 'value' && each.value !== argument ? variablesOf(copy, each.value) : [],
    );
  return sourcesOf(call, { flow: copy.flow, summaryOf: summaryAt }).flatMap((source) => {
    const { argument } = source.kind === 'result' ? source : { argument: undefined };
    return source.kind === 'result' && argument !== undefined && isPartOfArgument(source)
      ? naming.namesOf(argument).map((named) => stepped(named, some, type, others(argument)))
      : [];
  });
}

/**
 * Whether a call's result is the argument `source` passes, a part of it, or something it reaches
 * (`x` of `id(x)`, `s.xs` of a getter, `rows[0]`): never said which.
 */
function isPartOfArgument(source: ResultSource): boolean {
  return (
    source.input.kind === 'parameter' &&
    !source.items &&
    (source.relation === 'reachedBy' || source.relation === 'aliases')
  );
}

/**
 * Whether `call` is the `op_index` call the language made for an index expression: the one call
 * made at an `Index`, its write back apart by its role.
 */
function isIndexCall(call: OperationOf<'call'>): boolean {
  return call.site.kind === 'Index' && call.role === undefined;
}

/** The step a part read takes, with the variables its key reads; none for a narrowing. */
function stepOf(
  naming: Reading,
  part: Part,
): { readonly step: NameStep; readonly keyedBy: readonly ValueId[] } | undefined {
  switch (part.kind) {
    case 'inside':
      return undefined;
    case 'behind':
    case 'given':
      return { step: { kind: 'part', key: `>${part.kind}` }, keyedBy: [] };
    case 'element':
    case 'keyed':
      return keyOf(naming, part.key);
    case 'step':
      return fixedStepOf(part.step);
    default:
      return { step: { kind: 'some' }, keyedBy: [] };
  }
}

/** The step of a part a pattern or a member access reads at a name its type fixes. */
function fixedStepOf(
  step: Extract<Part, { kind: 'step' }>['step'],
): { readonly step: NameStep; readonly keyedBy: readonly ValueId[] } | undefined {
  const part = (key: string) => ({ step: { kind: 'part' as const, key }, keyedBy: [] });
  if (typeof step === 'number') {
    return part(`.${step}`);
  }
  switch (step.kind) {
    case 'field':
      return part(`.${step.name}`);
    case 'variantField':
      return part(`.${step.variant}.${step.name}`);
    case 'member':
    case 'downcast':
      return undefined;
    default:
      return { step: { kind: 'some' }, keyedBy: [] };
  }
}

/** The element step `key` names: by its constant, where it is one, else by the variables it reads. */
function keyOf(
  { copy }: Reading,
  key: ValueId,
): { readonly step: NameStep; readonly keyedBy: readonly ValueId[] } {
  const producer = copy.producerOf(key);
  const constant =
    producer?.op === 'compute' && producer.computation.kind === 'constant'
      ? JSON.stringify(producer.computation.form, (_, each: unknown) =>
          typeof each === 'bigint' ? `${each}n` : each,
        )
      : undefined;
  return { step: { kind: 'element', constant, key }, keyedBy: variablesOf(copy, key) };
}

/** The variables `value` was computed from, through the temporaries between. */
function variablesOf(
  copy: CopyFlow,
  value: ValueId,
  seen = new Set<ValueId>(),
): readonly ValueId[] {
  if (seen.has(value)) {
    return [];
  }
  seen.add(value);
  if (copy.flow.values[value]?.kind === 'variable') {
    return [value];
  }
  const producer = copy.producerOf(value);
  return producer === undefined
    ? []
    : operandsOf(producer).flatMap((each) => variablesOf(copy, each, seen));
}

/** The values `operation` computes its own from. */
function operandsOf(operation: Operation): readonly ValueId[] {
  switch (operation.op) {
    case 'copy':
    case 'read':
      return [operation.from];
    case 'compute':
    case 'unknown':
      return operation.operands;
    case 'make':
      return operation.parts;
    case 'call':
    case 'callValue':
      return operation.arguments.map((each) =>
        each.kind === 'value' ? each.value : each.place.root,
      );
    default:
      return [];
  }
}
