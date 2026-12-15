/**
 * A field's value as the text an input edits, by the field's value kind. The tree gives a value as
 * JSON and `Set` takes JSON, so a typed text is encoded by its kind: `10115` is a number only in a
 * number field.
 *
 * - An emptied input sets `null`, whatever its kind: the field is unanswered again, so an optional
 *   field can be cleared and a required one says so.
 * - A text that holds no value of the kind (a half-typed number) encodes to nothing: the input keeps
 *   it as a draft, and the field keeps its last value.
 * - A number is encoded from the value it reads as, never from its text, which a number input lets
 *   hold what JSON doesn't (`.5`, `007`). An integer goes through `BigInt`, as an Int crosses as
 *   one, so its digits survive past 2^53; a number's JSON is shown as written, for the same reason.
 * - A datetime travels as RFC 3339 in UTC, and an input edits it in the browser's local time.
 */

import type { ValueKind } from './tree.ts';

const wholeNumber = /^\s*[+-]?\d+\s*$/u;

const millisecondsPerMinute = 60_000;

/** `yyyy-mm-ddThh:mm`, a `datetime-local` input's value. */
const localDatetimeLength = 16;

interface KindText {
  /** The `<input type>` that edits it. */
  readonly input: string;
  /** The text shown for a value, given as JSON. */
  readonly text: (json: string) => string;
  /** The JSON a typed text sets, or `undefined` when it holds no value. */
  readonly json: (text: string) => string | undefined;
}

const plain: KindText = {
  input: 'text',
  text: (json) => String(JSON.parse(json)),
  json: (text) => JSON.stringify(text),
};

/** A JSON number's text is the number as written. */
const asWritten = (json: string) => json;

const kinds = {
  Text: plain,
  File: plain,
  Date: { ...plain, input: 'date' },
  Number: {
    input: 'number',
    text: asWritten,
    json: (text) => {
      const read = Number(text);
      return text.trim() === '' || !Number.isFinite(read) ? undefined : JSON.stringify(read);
    },
  },
  Integer: {
    input: 'number',
    text: asWritten,
    json: (text) => (wholeNumber.test(text) ? BigInt(text.trim()).toString() : undefined),
  },
  Boolean: {
    input: 'checkbox',
    text: asWritten,
    json: (text) => (text === 'true' || text === 'false' ? text : undefined),
  },
  Datetime: {
    input: 'datetime-local',
    text: (json) => localDatetime(new Date(JSON.parse(json))),
    json: (text) => {
      const at = new Date(text);
      return Number.isNaN(at.getTime()) ? undefined : JSON.stringify(at.toISOString());
    },
  },
} satisfies Record<ValueKind['_type'], KindText>;

/** The `<input type>` that edits a value of `kind`. */
export function inputTypeOf(kind: ValueKind): string {
  return kinds[kind._type].input;
}

/** The text an input shows for `json`, a field's value; empty while unanswered. */
export function textOf(kind: ValueKind, json: string | null): string {
  return json === null ? '' : kinds[kind._type].text(json);
}

/** The JSON `text` sets on a field of `kind`: `null` when emptied, `undefined` while it holds no value. */
export function jsonOf(kind: ValueKind, text: string): string | undefined {
  return text === '' ? 'null' : kinds[kind._type].json(text);
}

/** `at` as a `datetime-local` input's value, in local time. */
function localDatetime(at: Date): string {
  const local = new Date(at.getTime() - at.getTimezoneOffset() * millisecondsPerMinute);
  return local.toISOString().slice(0, localDatetimeLength);
}
