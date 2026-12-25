/**
 * What a value kept is a value of (kept-twice.ts): a variable's value as one write gave it, or a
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
 *   both keys are constants that differ; `some` part clashes with any.
 * - **A key read out of a variable** names its element only while the variable holds that value:
 *   written again, the names keyed by it are forgotten, as a variable's own value is, so a loop
 *   keeping `rows[i]` each pass keeps an element of its own each time (`Named.keyedBy`). An item a
 *   cursor gives is its loop variable's value, named by the variable alone.
 *
 * Rejected: naming what a call gives by its summary's input paths. A summary relates a result to a
 * whole input, never to the part it read (`fn xsOf(s: S): s.xs` "aliases s"), so every such result
 * is `some` part; a result aliasing its argument is taken as holding it whole (`heldInResult`).
 */

import type { Operation, OperationOf, Part, Place, ValueId } from '../../surface/flow/flow-ir.ts';
import { sourcesOf } from '../lifetimes/summaries/value-sources.ts';
import type { SummaryAt } from './blame.ts';
import type { CopyFlow } from './flow-facts.ts';

/** A step from a value to a part of it (the banner). */
export type NameStep =
  | { readonly kind: 'part'; readonly key: string }
  | { readonly kind: 'element'; readonly constant: string | undefined }
  | { readonly kind: 'some' };

/** A variable's value as the write `written` gave it, or the part of it `path` leads to. */
export interface Named {
  readonly variable: ValueId;
  readonly written: string;
  readonly path: readonly NameStep[];
  /** The variables whose values the path's keys were computed from (the banner). */
  readonly keyedBy: readonly ValueId[];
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
export function namesClash(first: Named, second: Named): boolean {
  if (first.variable !== second.variable || first.written !== second.written) {
    return false;
  }
  const shared = Math.min(first.path.length, second.path.length);
  for (let index = 0; index < shared; index += 1) {
    const [one, other] = [first.path[index], second.path[index]];
    if (one === undefined || other === undefined || one.kind === 'some' || other.kind === 'some') {
      return true;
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
  return stepped(named, { kind: 'some' });
}

/** A path with `step` after it; unchanged past `some`, which names every part below. */
function stepped(named: Named, step: NameStep, keyedBy: readonly ValueId[] = []): Named {
  return named.path.at(-1)?.kind === 'some'
    ? named
    : { ...named, path: [...named.path, step], keyedBy: [...named.keyedBy, ...keyedBy] };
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

/** The steps `place` takes into its root: `some` from the first part nothing names. */
export function placeSteps(reading: Reading, place: Place): readonly NameStep[] {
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
      return step === undefined
        ? whole
        : whole.map((named) => stepped(named, step.step, step.keyedBy));
    }
    case 'call':
      return namesOfResult(naming, operation);
    default:
      return [];
  }
}

/** What a call's result names: an element of its container, or some part of what reaches it. */
function namesOfResult(naming: Naming, call: OperationOf<'call'>): readonly Named[] {
  const { copy, summaryAt } = naming;
  const element = copy.elementReadBy(call);
  if (element !== undefined) {
    const key = keyOf(naming, element.key);
    return naming.namesOf(element.of).map((named) => stepped(named, key.step, key.keyedBy));
  }
  // Which part of an argument a result is, its other arguments may decide: `byId(table, id)`.
  const others = (argument: ValueId) =>
    call.arguments.flatMap((each) =>
      each.kind === 'value' && each.value !== argument ? variablesOf(copy, each.value) : [],
    );
  return sourcesOf(call, { flow: copy.flow, summaryOf: summaryAt }).flatMap((source) => {
    const { argument } = source.kind === 'result' ? source : { argument: undefined };
    return source.kind === 'result' &&
      argument !== undefined &&
      source.input.kind === 'parameter' &&
      source.relation === 'reachedBy' &&
      !source.items
      ? naming.namesOf(argument).map((named) => stepped(named, { kind: 'some' }, others(argument)))
      : [];
  });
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
  return { step: { kind: 'element', constant }, keyedBy: variablesOf(copy, key) };
}

/** The variables `value` was computed from, through the temporaries between. */
function variablesOf(copy: CopyFlow, value: ValueId, seen = new Set<ValueId>()): readonly ValueId[] {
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
