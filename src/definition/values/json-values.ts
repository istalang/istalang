/**
 * JSON as values of the json module's `Json` (spec §17.4), the recursive union `None | Bool | Int |
 * Float | String | Array<Json> | Map<String, Json>` (§4.6), and the two forms JSON takes outside
 * an instance: text, and the JavaScript values a host works with. The compiled codecs turn typed
 * values into `Json` and back (docs/arch/boundary.md); this module only moves `Json` across, for
 * the json module's natives and the runtime's host boundary alike.
 *
 * - A `Json` value is its union's enum's variant (definition/tables/types.ts): each member's
 *   variant is found in the entry by what its one field holds, `None` by holding nothing, never by
 *   a variant's name, which is the member as the compiler spells it.
 * - A host sees what `JSON.parse` of the text would give it, except that every integer is a
 *   `bigint`, so none loses digits and a host can tell an `Int` from a `Float`. Coming back, a
 *   bigint or a whole number is an `Int`, any other number a `Float`, so a host need not say which
 *   it means; and `undefined` reads as `JSON.stringify` writes it, `null`, or a field left out of
 *   an object, so a host function returning nothing gives `Unit` or `none`.
 * - Text is that JavaScript value in the canonical form (definition/formats/codec.ts): an integer
 *   keeps every digit at any size and an object's entries are sorted by key, so equal values always
 *   give the same text (§17.4). Read back, whether a number is an `Int` is decided by the codec
 *   from its written value (`exact` numbers), never by the double it rounds to, so text gives a
 *   bigint for every `Int` and a number for every `Float`. A float JSON can't hold, NaN or an infinity, is `null`, as
 *   `JSON.stringify` writes it. A key given twice in one object is refused, whatever its values,
 *   rather than resolved by position (codec.ts).
 * - `Json` nests no deeper than a persisted value may (`maximumDepth`), checked before either
 *   form is walked, so deep input is refused instead of overflowing the host's stack.
 * - What a host gets is frozen, and an array or a map given before, unchanged, is the same object
 *   again (spec §17.4, docs/arch/boundary.md): a host may skip work by reference equality.
 */

import { memo } from '../../foundation/structures/memo/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { decodeJson, encodeJson, NestingError } from '../formats/codec.ts';
import type { TypeId } from '../table-ids.ts';
import { hasRole } from '../tables/type-facts.ts';
import type { RunType, TypeReference } from '../tables/types.ts';
import { arrayValue, variantValue } from './builders.ts';
import { maximumDepth } from './depth.ts';
import { closureFreeMap } from './equality.ts';
import { elementsOf, mapValueOf } from './kinds.ts';
import { type CompositeValue, isComposite, type Value } from './values.ts';

/** A member of `Json`, by what its values are. */
type JsonMember = 'None' | 'Bool' | 'Int' | 'Float' | 'String' | 'Array' | 'Map';

/** The type entry the program's `Json` has, and the variant each member's values are. */
export interface JsonType {
  readonly type: TypeId;
  readonly variants: Readonly<Record<JsonMember, number>>;
  /** Each variant's member, by its index: the inverse of `variants`. */
  readonly members: readonly JsonMember[];
}

const jsonTypes = new WeakMap<readonly RunType[], JsonType | undefined>();

/** Where `types` holds `Json`, looked up once per table; undefined for a program without it. */
function jsonTypeIn(types: readonly RunType[]): JsonType | undefined {
  return memo(jsonTypes, types, () => findJsonType(types));
}

/** Where `types` holds `Json`, which code that handles `Json` values knows it does. */
export function jsonTypeOf(types: readonly RunType[]): JsonType {
  const shape = jsonTypeIn(types);
  if (shape === undefined) {
    unreachable('A Json value reached a program without the Json type.');
  }
  return shape;
}

function findJsonType(types: readonly RunType[]): JsonType | undefined {
  const type = types.findIndex((_entry, index) => hasRole(types, index, 'json'));
  const entry = types[type];
  if (entry?.kind !== 'enum') {
    return undefined;
  }
  const members = entry.variants.map(({ fields: [field] }) => memberHolding(types, field?.type));
  const variants = Object.fromEntries(members.map((member, index) => [member, index]));
  return { type, variants: variants as Record<JsonMember, number>, members };
}

/** The member whose variant's one field has the type `reference`; `None`'s holds nothing. */
function memberHolding(
  types: readonly RunType[],
  reference: TypeReference | undefined,
): JsonMember {
  switch (reference?.kind) {
    case undefined:
      return 'None';
    case 'primitive':
      if (reference.name === 'Bool' || reference.name === 'Int' || reference.name === 'Float') {
        return reference.name;
      }
      return reference.name === 'String' ? 'String' : unreachable('Json holds no such primitive.');
    case 'named':
      if (hasRole(types, reference.type, 'array')) {
        return 'Array';
      }
      return hasRole(types, reference.type, 'map')
        ? 'Map'
        : unreachable('Json holds no such type.');
    default:
      return unreachable('Json holds no structural type.');
  }
}

/** Why JSON couldn't be read or written. */
export class JsonError extends Error {
  override readonly name = 'JsonError';
}

/** `json` as JSON text. */
export function jsonText(json: Value, shape: JsonType): string {
  return encodeJson(plainOfJson(json, shape));
}

/** The `Json` value JSON text holds; a JsonError for text that isn't JSON or nests too deeply. */
export function jsonOfText(text: string, shape: JsonType): Value {
  let parsed: unknown;
  try {
    parsed = decodeJson(text, maximumDepth, 'exact');
  } catch (error) {
    throw new JsonError(unreadMessage(error), { cause: error });
  }
  return jsonOf(parsed, shape, textNumbers);
}

/** Why JSON text couldn't be read, as `decodeJson` refused it. */
function unreadMessage(error: unknown): string {
  if (error instanceof NestingError) {
    return `JSON nests deeper than ${maximumDepth} levels.`;
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * `json` as the JavaScript value a host works with: `JSON.parse` of its text, integers as bigints,
 * deeply frozen. An array or a map kept since it was last given is the same object again.
 */
export function plainOfJson(json: Value, shape: JsonType): unknown {
  return plainAt(json, shape, 0).plain;
}

/** A `Json` value's plain JavaScript, and how many levels nest below it. */
interface Plain {
  readonly plain: unknown;
  readonly height: number;
}

/**
 * The plain JavaScript of each `Json` array and map, by the array or map itself: a conversion into
 * `Json` wraps it anew, so the wrapping variant is no key. Forgotten as the array or map changes
 * in place (`forgetPlainOf`).
 */
const plains = new WeakMap<CompositeValue, Plain>();

/** Forgets the plain JavaScript made of `node`, which changed in place. */
export function forgetPlainOf(node: CompositeValue): void {
  plains.delete(node);
}

/**
 * `json`, standing `depth` levels deep, as plain JavaScript. A part met before isn't walked again,
 * so its height tells whether it nests too deeply where it stands now.
 */
function plainAt(json: Value, shape: JsonType, depth: number): Plain {
  const [member, value] = partsOf(json, shape, depth);
  if (member !== 'Array' && member !== 'Map') {
    return { plain: primitivePlain(member, value), height: 0 };
  }
  const node =
    value !== undefined && isComposite(value)
      ? value
      : unreachable(`A Json ${member} holds no ${member.toLowerCase()}.`);
  const known = plains.get(node);
  if (known !== undefined) {
    if (depth + known.height > maximumDepth) {
      throw nestingError();
    }
    return known;
  }
  const made = member === 'Array' ? arrayPlain(node, shape, depth) : mapPlain(node, shape, depth);
  plains.set(node, made);
  return made;
}

function primitivePlain(member: JsonMember, value: Value | undefined): unknown {
  switch (member) {
    case 'None':
      return null;
    case 'Float':
      return typeof value === 'number' && Number.isFinite(value) ? value : null;
    default:
      return value;
  }
}

function arrayPlain(array: CompositeValue, shape: JsonType, depth: number): Plain {
  const items = elementsOf(array).map((item) => plainAt(item, shape, depth + 1));
  return {
    plain: Object.freeze(items.map((item) => item.plain)),
    height: heightAbove(items),
  };
}

function mapPlain(map: CompositeValue, shape: JsonType, depth: number): Plain {
  const entries = mapValueOf(map).entries.map(
    ([key, item]) => [String(key), plainAt(item, shape, depth + 1)] as const,
  );
  return {
    plain: Object.freeze(Object.fromEntries(entries.map(([key, item]) => [key, item.plain]))),
    height: heightAbove(entries.map(([, item]) => item)),
  };
}

/** The height of a `Json` array or map holding `parts`: none below an empty one. */
function heightAbove(parts: readonly Plain[]): number {
  return parts.length === 0 ? 0 : 1 + Math.max(...parts.map((part) => part.height));
}

/** Which member a JavaScript number is, by where the value came from. */
type NumberMember = (number: number) => 'Int' | 'Float';

/** A host's numbers: a whole one is an `Int`, so a host need not say which it means. */
const hostNumbers: NumberMember = (number) => (Number.isInteger(number) ? 'Int' : 'Float');

/** Text's numbers, decoded `exact`: every `Int` is already a bigint, so a number is a `Float`. */
const textNumbers: NumberMember = () => 'Float';

/** The `Json` value a host's JavaScript value holds; a JsonError for one that JSON can't hold. */
export function jsonOfPlain(plain: unknown, shape: JsonType): Value {
  return jsonOf(plain, shape, hostNumbers);
}

/** The `Json` value `plain` holds, its numbers' members read by `numbers`. */
function jsonOf(plain: unknown, shape: JsonType, numbers: NumberMember, depth = 0): Value {
  if (depth > maximumDepth) {
    throw nestingError();
  }
  const of = (member: JsonMember, value?: Value): Value =>
    variantValue(shape.type, shape.variants[member], value === undefined ? [] : [value]);
  switch (typeof plain) {
    case 'boolean':
      return of('Bool', plain);
    case 'string':
      return of('String', plain);
    case 'undefined':
      return of('None');
    case 'bigint':
      return of('Int', plain);
    case 'number':
      if (!Number.isFinite(plain)) {
        throw new JsonError(
          Number.isNaN(plain) ? "JSON can't hold NaN." : "A JSON number is beyond a Float's range.",
        );
      }
      return numbers(plain) === 'Int' ? of('Int', BigInt(plain)) : of('Float', plain);
    case 'object':
      if (plain === null) {
        return of('None');
      }
      if (Array.isArray(plain)) {
        const items = plain.map((item: unknown) => jsonOf(item, shape, numbers, depth + 1));
        return of('Array', arrayValue(items));
      }
      return of(
        'Map',
        closureFreeMap(
          Object.entries(plain)
            .filter(([, item]) => item !== undefined)
            .map(([key, item]) => [key, jsonOf(item, shape, numbers, depth + 1)]),
        ),
      );
    default:
      throw new JsonError(`JSON can't hold a ${typeof plain}.`);
  }
}

/** Whether `value` is a value of the program's `Json`. */
function isJsonValue(
  value: Value,
  shape: JsonType,
): value is Extract<Value, { readonly kind: 'variant' }> {
  return (
    value !== null && isComposite(value) && value.kind === 'variant' && value.type === shape.type
  );
}

function nestingError(): JsonError {
  return new JsonError(`JSON nests deeper than ${maximumDepth} levels.`);
}

/** The member `json` is a value of, and that value: what walking it reads at each level. */
function partsOf(
  json: Value,
  shape: JsonType,
  depth: number,
): readonly [JsonMember, Value | undefined] {
  if (depth > maximumDepth) {
    throw nestingError();
  }
  if (!isJsonValue(json, shape)) {
    unreachable('Expected a Json value.');
  }
  const member = shape.members[json.variant] ?? unreachable('Json has no such variant.');
  return [member, json.fields[0]];
}
