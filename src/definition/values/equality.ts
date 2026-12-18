/**
 * The built-in `==` and map keys (§19.3, §10.2) over the runtime's values: the rules are
 * foundation/language/values/index.ts's, shared with compile time's constants; this module shows
 * them the runtime's values. Handles compare by identity (§7.2), an extern value by its payload's
 * JSON, a closure by the body its entry runs (§6.4, `bodyOf`), so two instances of one function, or
 * of a lambda in it, with equal captures are equal; a closure of a `wrapping` entry as the function
 * value it converts (§6.4), so a conversion of `f` equals `f` converted any other way. Everything that compares values or builds maps
 * at run time, the run and the std natives alike, uses the semantics of its program's function
 * table.
 *
 * A head never compares a value's type: two values compared are of one static type, so their
 * declarations agree, and only their instantiation may differ, as a value converted part by part
 * keeps its own where its layout stays (§8.1): a `Box<"s">` taken as a `Box<String>` equals one
 * built as a `Box<String>`. A union's or an `any` type's value is a variant of its enum, so the
 * variant tells its members apart.
 */

import { type MapOf, ValueSemantics } from '../../foundation/language/values/index.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { encodeJson } from '../formats/codec.ts';
import { bodyOf, type FunctionDefinition } from '../tables/functions.ts';
import { mapValue } from './builders.ts';
import { type CompositeValue, childValues, isComposite, type Value } from './values.ts';

export type MapValue = MapOf<Value>;

/** `==` and maps over the values of one program. */
export type RuntimeValues = ValueSemantics<Value>;

/** What `==` reads of a function table's entry: the body it runs, and whether it wraps a value. */
type EqualityEntry = Pick<FunctionDefinition, 'body'> & { readonly wrapping?: true | undefined };

const semantics = new WeakMap<readonly EqualityEntry[], RuntimeValues>();

/**
 * `==` and maps over the values of the program whose function table is `functions`: one per table,
 * so every run of a bound program shares the tables of its maps' keys.
 */
export function valueSemanticsOf(functions: readonly EqualityEntry[]): RuntimeValues {
  return memo(semantics, functions, () => {
    const body = (index: number) => bodyOf(functions, index);
    const seen = (value: Value) => seenThrough(value, functions);
    return new ValueSemantics<Value>({
      shapeOf: (given) => {
        const value = seen(given);
        if (!isComposite(value)) {
          return { kind: 'primitive', value };
        }
        return value.kind === 'map'
          ? { kind: 'map', map: value }
          : { kind: 'composite', parts: childValues(value) };
      },
      sameHead: (given, other) => {
        const [first, second] = [seen(given), seen(other)];
        return isComposite(first) && isComposite(second) && sameHead(first, second, body);
      },
      headKey: (given) => {
        const value = seen(given);
        return isComposite(value) ? headKey(value, body) : '';
      },
      newMap: mapValue,
    });
  });
}

/** `value`, a closure of a `wrapping` entry seen as the function value it converts (the banner). */
function seenThrough(value: Value, functions: readonly EqualityEntry[]): Value {
  let seen = value;
  while (isComposite(seen) && seen.kind === 'closure' && functions[seen.function]?.wrapping) {
    seen = seen.captures[0] ?? unreachable('A wrapping closure captures the value it converts.');
  }
  return seen;
}

/**
 * A map of `entries`, whose keys hold no closure, built outside any program: a JSON object's, a
 * regex match's named groups. No closure among them, no function table decides their equality.
 */
export function closureFreeMap(entries: readonly (readonly [Value, Value])[]): MapValue {
  return valueSemanticsOf(noFunctions).mapOf(entries);
}

const noFunctions: readonly EqualityEntry[] = [];

/** Whether two composites agree on everything but their parts. */
function sameHead(
  left: CompositeValue,
  right: CompositeValue,
  body: (index: number) => number,
): boolean {
  switch (left.kind) {
    case 'handle':
      return right.kind === 'handle' && left.object === right.object;
    case 'extern':
      return right.kind === 'extern' && samePayload(left.payload, right.payload);
    case 'variant':
      return right.kind === 'variant' && left.variant === right.variant;
    case 'closure':
      return right.kind === 'closure' && body(left.function) === body(right.function);
    default:
      return left.kind === right.kind;
  }
}

/** A composite's head as text: its kind, with its variant, payload, body or object. */
function headKey(value: CompositeValue, body: (index: number) => number): string {
  switch (value.kind) {
    case 'handle':
      return `handle:${value.object}`;
    case 'extern':
      return `extern:${encodeJson(value.payload)}`;
    case 'variant':
      return `variant${value.variant}`;
    case 'closure':
      return `closure${body(value.function)}`;
    default:
      return value.kind;
  }
}

/**
 * Whether two extern payloads are one value: one canonical JSON text (../formats/codec.ts), since a
 * snapshot round trip rebuilds every object a payload holds.
 */
function samePayload(first: unknown, second: unknown): boolean {
  return first === second || encodeJson(first) === encodeJson(second);
}
