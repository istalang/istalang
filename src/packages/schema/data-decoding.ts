/**
 * Reading plain data (foundation/language/values/constant-data.ts) into the values of a schema,
 * collecting what is wrong rather than stopping at it: each problem holds the path of the part that
 * is wrong, for whoever has the source to place it at the code that wrote it. A part that can't be
 * read reads as undefined, so a decoder goes on and reports every problem at once.
 */

import type { Diagnostic } from '../../foundation/diagnostics/diagnostic.ts';
import type { ConstantData, DataPath } from '../../foundation/language/values/constant-data.ts';
import type { Span } from '../../foundation/text/span.ts';
import { packageDiagnostics } from './diagnostics.ts';

/** One thing wrong with a value, at the path of the part that is wrong. */
export interface Problem {
  readonly path: DataPath;
  readonly diagnostic: (span: Span) => Diagnostic;
}

/** A decoded value, or what is wrong with the data. */
export type Decoded<Value> =
  | { readonly kind: 'decoded'; readonly value: Value }
  | { readonly kind: 'invalid'; readonly problems: readonly Problem[] };

/** One entry of a map with String keys, with the paths to its value and to its key. */
export interface MapEntryRead {
  readonly key: string;
  readonly value: ConstantData;
  readonly path: DataPath;
  readonly keyPath: DataPath;
}

/** Collects what is wrong while a value is read; a part it can't read reads as undefined. */
export class Decoding {
  readonly problems: Problem[] = [];

  report(path: DataPath, diagnostic: (span: Span) => Diagnostic): undefined {
    this.problems.push({ path, diagnostic });
  }

  expected(path: DataPath, expected: string): undefined {
    return this.report(path, (span) => packageDiagnostics.wrongValue(span, expected));
  }

  /** The fields of a struct or variant, each with the path to it. */
  fields(data: ConstantData, path: DataPath, expected: string): Fields | undefined {
    return data.kind === 'struct' || data.kind === 'variant'
      ? fieldsOf(data, path, this)
      : this.expected(path, expected);
  }

  string(data: ConstantData | undefined, path: DataPath): string | undefined {
    return data?.kind === 'primitive' && typeof data.value === 'string'
      ? data.value
      : this.expected(path, 'a String');
  }

  strings(data: ConstantData | undefined, path: DataPath): readonly string[] {
    if (data?.kind !== 'array') {
      return this.expected(path, 'an Array<String>') ?? [];
    }
    return data.elements.flatMap(
      (element, index) => this.string(element, [...path, { kind: 'item', index }]) ?? [],
    );
  }

  /** A map's entries with String keys, each value with the path to it. */
  entries(data: ConstantData | undefined, path: DataPath): readonly MapEntryRead[] {
    if (data?.kind !== 'map') {
      return this.expected(path, 'a Map') ?? [];
    }
    return data.entries.flatMap(([key, value]) => {
      const text =
        key.kind === 'primitive' && typeof key.value === 'string' ? key.value : undefined;
      return text === undefined
        ? (this.expected(path, 'String keys') ?? [])
        : [
            {
              key: text,
              value,
              path: [...path, { kind: 'entry', key: text }],
              keyPath: [...path, { kind: 'key', key: text }],
            },
          ];
    });
  }

  decoded<Value>(value: NonNullable<Value> | undefined): Decoded<NonNullable<Value>> {
    return value === undefined || this.problems.length > 0
      ? { kind: 'invalid', problems: this.problems }
      : { kind: 'decoded', value };
  }
}

/** A struct's or variant's fields, read by name. */
export interface Fields {
  readonly decoding: Decoding;
  /** The path to the field `name`. */
  readonly pathOf: (name: string) => DataPath;
  readonly data: (name: string) => ConstantData | undefined;
  readonly string: (name: string) => string | undefined;
}

function fieldsOf(
  { kind, fields }: Extract<ConstantData, { kind: 'struct' | 'variant' }>,
  path: DataPath,
  decoding: Decoding,
): Fields {
  const names = [...fields.keys()];
  const pathOf = (name: string): DataPath => [
    ...path,
    kind === 'struct'
      ? { kind: 'field', name }
      : { kind: 'variantField', name, position: names.indexOf(name) },
  ];
  const data = (name: string) => fields.get(name);
  return { decoding, pathOf, data, string: (name) => decoding.string(data(name), pathOf(name)) };
}

/** The field `name` built by `build`, or reported by `invalid` where it builds none. */
export function checked<Value>(
  fields: Fields,
  name: string,
  build: (text: string) => Value | undefined,
  invalid: (span: Span, text: string) => Diagnostic,
): Value | undefined {
  const text = fields.string(name);
  const value = text === undefined ? undefined : build(text);
  return value === undefined && text !== undefined
    ? fields.decoding.report(fields.pathOf(name), (span) => invalid(span, text))
    : value;
}
