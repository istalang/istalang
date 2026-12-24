/**
 * The one JSON text form for everything the toolchain persists as text: snapshots, extern
 * signatures, extern payloads and values crossing the host boundary.
 *
 * - Integers are exact at any size. lossless-json writes a bigint as plain digits and gives the
 *   decoder each number's source text, so a whole number outside the safe range decodes to a bigint
 *   instead of being rounded, whether it is written as plain digits, as long as its text, or with a
 *   fraction or an exponent within a double's range (`1e20`, `12345678901234567890.0`): its value
 *   comes from its digits and exponent, never through a double. Past a double's range a fraction or
 *   an exponent decodes to an infinity, which a reader refuses (spec §19.2, `1e400`), so a short
 *   text never spells a number of unbounded size. A safe integer decodes to a number, which keeps
 *   indexes plain.
 * - The text is canonical: object keys sorted by UTF-16 code unit (the order RFC 8785 uses), no
 *   whitespace. Equal values therefore have one text, whatever order their keys were
 *   built or received in. It is written from the sorted entries themselves, since a JavaScript
 *   object puts keys that spell array indexes first, in numeric order, whatever order it is given.
 * - A reader may bound how deeply the text nests: that is checked on the text itself, before the
 *   parser, which recurses on the host's stack, walks it (`NestingError`).
 * - An object naming one key twice is refused, whatever the two values (spec §19.2): a reader
 *   keeping exact integers has no last-wins to fall back on. lossless-json refuses only differing
 *   values (its `onDuplicateKey` is never asked about equal ones), so the same scan that measures
 *   depth collects each object's keys; a repeat is reported once the parser has read the text, so
 *   text that isn't JSON is refused as such first.
 * - JSON has no float that differs from an integer. Schemas that need the distinction tag their
 *   floats (values/on-disk.ts); this layer stays type-agnostic. JSON that keeps none, such as
 *   `json.parse`'s text or an extern payload, has its numbers decoded `exact`: whether one is
 *   whole is decided here, once, by its written value, never by the double it rounds to. A payload
 *   inside a persisted text, decoded `plain` with the rest, is made so afterwards
 *   (`exactIntegers`), since a decoded safe integer is a number.
 */

import { parse } from 'lossless-json';
import { compareOrdered } from '../../foundation/language/values/order.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';

const integerSyntax = /^-?\d+$/u;

/**
 * Encodes a JSON-shaped value (bigints allowed) as canonical text: `undefined` is left out of an
 * object and written as `null` in an array, as `JSON.stringify` does.
 */
export function encodeJson(value: unknown): string {
  if (value === undefined) {
    unreachable('Only JSON-shaped values can be encoded.');
  }
  return written(value);
}

function written(value: unknown): string {
  switch (typeof value) {
    case 'bigint':
      return value.toString();
    case 'number':
    case 'boolean':
    case 'string':
      return JSON.stringify(value);
    case 'undefined':
      return 'null';
    case 'object':
      if (value === null) {
        return 'null';
      }
      if (Array.isArray(value)) {
        return `[${value.map(written).join(',')}]`;
      }
      return writtenObject(value as Readonly<Record<string, unknown>>, written);
    default:
      return unreachable(`JSON holds no ${typeof value}.`);
  }
}

/**
 * `object`'s text, its items written by `write`, one left undefined left out. It is built up in
 * place: lowering compares code by it, an instruction at a time.
 */
export function writtenObject(
  object: Readonly<Record<string, unknown>>,
  write: (item: unknown) => string,
): string {
  let text = '';
  for (const key of sortedKeysOf(object)) {
    const item = object[key];
    if (item !== undefined) {
      text += `${text === '' ? '' : ','}${JSON.stringify(key)}:${write(item)}`;
    }
  }
  return `{${text}}`;
}

/** `object`'s keys by UTF-16 code unit, sorted only where they aren't built in that order. */
function sortedKeysOf(object: object): readonly string[] {
  const keys = Object.keys(object);
  const ordered = keys.every((key, at) => at === 0 || (keys[at - 1] ?? '') < key);
  return ordered ? keys : keys.sort(compareOrdered);
}

/** Raised where JSON text nests deeper than its reader allows. */
export class NestingError extends Error {
  override readonly name = 'NestingError';
}

/**
 * How decoding gives JSON's numbers. `plain`, for the formats the toolchain persists: a safe
 * integer as a number, which keeps indexes plain, any other whole number as a bigint. `exact`, for
 * JSON whose ints and floats only its text tells apart: every number whose written value is whole
 * as a bigint, every other as a number, so its reader tells them apart by `typeof` alone.
 */
export type JsonNumbers = 'plain' | 'exact';

/**
 * Decodes JSON text, its numbers in the form `numbers` names. Text nesting deeper than `deepest`
 * levels is refused before it is parsed (`NestingError`).
 */
export function decodeJson(
  text: string,
  deepest = Number.POSITIVE_INFINITY,
  numbers: JsonNumbers = 'plain',
): unknown {
  const { depth, repeatedKey } = scanned(text);
  if (depth > deepest) {
    throw new NestingError(`JSON text nests deeper than ${deepest} levels.`);
  }
  const json = parse(text, null, numberDecoders[numbers]);
  if (repeatedKey !== undefined) {
    throw new SyntaxError(`Duplicate key '${repeatedKey}': an object names it twice.`);
  }
  return json;
}

/** A JSON string token, escapes included, matched where the scan stands. */
const jsonString = /"(?:[^"\\]|\\.)*"/uy;

/** An object being scanned: the keys it named, and whether a key comes next. */
interface ScannedObject {
  readonly keys: Set<string>;
  keyNext: boolean;
}

type ScannedFrame = ScannedObject | 'array';

/**
 * What a scan of JSON text finds before it is parsed: how deeply it nests, counting brackets
 * outside strings, and the first key an object names twice. Text that isn't JSON is left to the
 * parser to refuse; the scan only must not misread it.
 */
function scanned(text: string): { depth: number; repeatedKey: string | undefined } {
  const open: ScannedFrame[] = [];
  let depth = 0;
  let repeatedKey: string | undefined;
  let at = 0;
  while (at < text.length) {
    if (text[at] === '"') {
      jsonString.lastIndex = at;
      const token = jsonString.exec(text)?.[0];
      if (token === undefined) {
        break;
      }
      repeatedKey ??= noteKey(open.at(-1), token);
      at += token.length;
    } else {
      depth = Math.max(depth, stepOver(open, text[at]));
      at += 1;
    }
  }
  return { depth, repeatedKey };
}

/**
 * Steps the open frames over `char`, outside any string: a bracket opens or closes one, a comma
 * makes an object's next string a key. Gives how many stand open after.
 */
function stepOver(open: ScannedFrame[], char: string | undefined): number {
  const top = open.at(-1);
  if (char === '{') {
    open.push({ keys: new Set(), keyNext: true });
  } else if (char === '[') {
    open.push('array');
  } else if (char === '}' || char === ']') {
    open.pop();
  } else if (char === ',' && top !== undefined && top !== 'array') {
    top.keyNext = true;
  }
  return open.length;
}

/**
 * Notes `token` as a key of the object `top` when one comes next there, and gives it back when that
 * object named it before.
 */
function noteKey(top: ScannedFrame | undefined, token: string): string | undefined {
  if (top === undefined || top === 'array' || !top.keyNext) {
    return undefined;
  }
  const key = JSON.parse(token) as string;
  const repeated = top.keys.has(key);
  top.keys.add(key);
  top.keyNext = false;
  return repeated ? key : undefined;
}

/** How deep a JSON-shaped value nests, each array and object a level; walked with a stack of its own. */
export function jsonDepth(value: unknown): number {
  let deepest = 0;
  const pending: (readonly [unknown, number])[] = [[value, 0]];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const [item, depth] = next;
    if (item !== null && typeof item === 'object') {
      deepest = Math.max(deepest, depth + 1);
      for (const child of Object.values(item)) {
        pending.push([child, depth + 1]);
      }
    }
  }
  return deepest;
}

/**
 * `json` with every whole number a bigint, the one form of JSON whose integers its text can't tell
 * from whole floats, such as an extern payload (values/on-disk.ts), which decoding gives back as
 * written.
 */
export function exactIntegers(json: unknown): unknown {
  if (typeof json === 'number') {
    return Number.isInteger(json) ? BigInt(json) : json;
  }
  if (Array.isArray(json)) {
    return json.map(exactIntegers);
  }
  if (json !== null && typeof json === 'object') {
    return Object.fromEntries(
      Object.entries(json).map(([key, item]) => [key, exactIntegers(item)]),
    );
  }
  return json;
}

/** A JSON number's parts: sign, digits before and after the point, exponent. */
const numberParts =
  /^(?<sign>-?)(?<whole>\d+)(?:\.(?<fraction>\d+))?(?:[eE](?<exponent>[+-]?\d+))?$/u;

/** Digits that are all zero, or none: what a whole number's dropped fraction must be. */
const zerosOnly = /^0*$/u;

const numberDecoders = {
  plain: plainNumber,
  exact: exactNumber,
} satisfies Record<JsonNumbers, (text: string) => number | bigint>;

function plainNumber(text: string): number | bigint {
  const number = Number(text);
  if (integerSyntax.test(text)) {
    return Number.isSafeInteger(number) ? number : BigInt(text);
  }
  return Number.isInteger(number) && !Number.isSafeInteger(number)
    ? (exactWhole(text) ?? number)
    : number;
}

function exactNumber(text: string): number | bigint {
  if (integerSyntax.test(text)) {
    return BigInt(text);
  }
  const number = Number(text);
  return Number.isFinite(number) ? (exactWhole(text) ?? number) : number;
}

/**
 * The exact integer a number written with a fraction or an exponent spells, if it is whole. Only
 * asked of a number a double holds, so the digits it writes out stay as few as a double's range
 * allows; zero is answered before its exponent is.
 */
function exactWhole(text: string): bigint | undefined {
  const parts = numberParts.exec(text)?.groups;
  if (parts === undefined) {
    return undefined;
  }
  const { sign = '', whole = '', fraction = '', exponent = '0' } = parts;
  const shift = Number(exponent) - fraction.length;
  const digits = whole + fraction;
  if (zerosOnly.test(digits)) {
    return 0n;
  }
  if (shift >= 0) {
    return BigInt(`${sign}${digits}${'0'.repeat(shift)}`);
  }
  const kept = digits.slice(0, shift);
  return zerosOnly.test(digits.slice(shift)) ? BigInt(`${sign}${kept || '0'}`) : undefined;
}
