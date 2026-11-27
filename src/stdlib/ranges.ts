/**
 * A range keeps the endpoint the program constructed, including its inclusivity. Integer
 * consumers count from the written start. Slices resolve positions against a sequence first;
 * only then can either domain turn an inclusive endpoint into an exclusive stop (§19.3).
 */

import { declaredVariant, fieldValueOf } from '../definition/values/declared-values.ts';
import type { Value } from '../definition/values/values.ts';
import { rangeEndLayout } from '../foundation/language/well-known/variants.ts';
import { unreachable } from '../foundation/structures/unreachable.ts';
import type { NativeContext } from '../runtime/natives/index.ts';
import { Panic } from '../runtime/natives/panic.ts';
import { int, optionalInt } from './values/arguments.ts';

type RangeEnd =
  | { readonly kind: typeof rangeEndLayout.open }
  | {
      readonly kind: typeof rangeEndLayout.exclusive | typeof rangeEndLayout.inclusive;
      readonly value: bigint;
    };

/** A prelude Range with its validated stride. */
export interface RangeValue {
  readonly start: bigint | undefined;
  readonly end: RangeEnd;
  readonly step: bigint;
}

type Types = Pick<NativeContext, 'types'>;

/** Reads the tag and payload by their declared names, independent of Definition layout. */
function endpointOf({ types }: Types, endpoint: Value): RangeEnd {
  const { name } = declaredVariant(types, endpoint);
  switch (name) {
    case rangeEndLayout.open:
      return { kind: name };
    case rangeEndLayout.inclusive:
    case rangeEndLayout.exclusive:
      return { kind: name, value: int(fieldValueOf(types, endpoint, rangeEndLayout.valueField)) };
    default:
      return unreachable(`Unexpected RangeEnd variant '${name}'.`);
  }
}

/** The prelude `Range` the native was passed; zero step panics on use. */
export function rangeOf(context: Types, range: Value | undefined): RangeValue {
  const field = (name: string) => fieldValueOf(context.types, range, name);
  const read = {
    start: optionalInt(context, field('start')),
    end: endpointOf(context, field('end')),
    step: int(field('step')),
  };
  if (read.step === 0n) {
    throw new Panic(`The range ${textOf(read)} has a step of 0.`);
  }
  return read;
}

/** The exclusive stop, after resolving the written bound in the consumer's coordinate system. */
export function exclusiveStop(
  { end, step }: RangeValue,
  resolve: (bound: bigint) => bigint = (bound) => bound,
): bigint | undefined {
  if (end.kind === rangeEndLayout.open) {
    return undefined;
  }
  const bound = resolve(end.value);
  if (end.kind === rangeEndLayout.exclusive) {
    return bound;
  }
  return step > 0n ? bound + 1n : bound - 1n;
}

/** Integer coordinates with an exclusive stop and a nonzero step. */
interface BoundedRange {
  readonly start: bigint;
  readonly end: bigint;
  readonly step: bigint;
}

/** The integer origin required to iterate or count a range. */
export function firstOf(range: RangeValue, doing: string): bigint {
  if (range.start === undefined) {
    throw new Panic(`${doing} needs a range with a start, not ${textOf(range)}.`);
  }
  return range.start;
}

/** The half-open integer bounds of a range with both ends. */
export function bounded(range: RangeValue, doing: string): BoundedRange {
  const start = firstOf(range, doing);
  const end = exclusiveStop(range);
  if (end === undefined) {
    throw new Panic(`${doing} needs a range with both ends, not ${textOf(range)}.`);
  }
  return { start, end, step: range.step };
}

/** How many strides from `start` fall before the exclusive stop in their direction. */
export function countOf({ start, end, step }: BoundedRange): bigint {
  const distance = step > 0n ? end - start : start - end;
  const stride = step > 0n ? step : -step;
  return distance > 0n ? (distance + stride - 1n) / stride : 0n;
}

/** Membership uses absolute integers; each step is measured from the start when present. */
export function reaches(range: RangeValue, value: bigint): boolean {
  const { start, step } = range;
  if (start === undefined && step !== 1n && step !== -1n) {
    throw new Panic(`The range ${textOf(range)} has no start for its step to count from.`);
  }
  const end = exclusiveStop(range);
  const afterStart = start === undefined || (step > 0n ? value >= start : value <= start);
  const beforeEnd = end === undefined || (step > 0n ? value < end : value > end);
  const onStep = start === undefined || (value - start) % step === 0n;
  return afterStart && beforeEnd && onStep;
}

/** Writes a range as stored, including the endpoint kind and any non-unit step. */
export function textOf({ start, end, step }: RangeValue): string {
  const written = end.kind === rangeEndLayout.open ? '' : end.value.toString();
  const dots = end.kind === rangeEndLayout.inclusive ? '..=' : '..';
  const ends = `${start ?? ''}${dots}${written}`;
  return step === 1n ? ends : `${ends} by ${step}`;
}
