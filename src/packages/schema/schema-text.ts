/**
 * Writing a module of the `/std/package` schema from values (proposal 18): the one writer of the
 * source the toolchain makes, a lockfile or a starter manifest, and the inverse of what the codec
 * reads (codec.ts). It writes the one constant as an indented value, importing exactly the schema
 * types the value names, and leaves the layout to the formatter, so the text is canonical: written
 * again from the same value it is the same, and a changed value is a reviewable diff.
 */

import { formatText } from '../../formatter/format.ts';
import { spelledDirective } from '../../formatter/imports.ts';
import { stringLiteralOf } from '../../foundation/language/string-literals.ts';
import { compareOrdered } from '../../foundation/language/values/order.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';

/** A type `/std/package` declares. */
type SchemaType = 'Package' | 'Source' | 'Lock' | 'Locked' | 'Pinned';

/** A struct's or a variant's fields, by name, in the order they are written. */
type WrittenFields = readonly (readonly [string, WrittenValue])[];

/**
 * A value of the schema as source writes it. It is the codec's (codec/) output, beside the
 * `ConstantData` its decoders read: written source names each struct's and variant's type, for the
 * imports and the `Type:` it writes, which data read back has no need of.
 */
export type WrittenValue =
  | { readonly kind: 'string'; readonly value: string }
  | { readonly kind: 'struct'; readonly type: SchemaType; readonly fields: WrittenFields }
  | WrittenVariant
  | { readonly kind: 'list'; readonly items: readonly WrittenValue[] }
  | { readonly kind: 'map'; readonly entries: readonly (readonly [string, WrittenValue])[] };

/** A variant of an enum the schema declares, as source writes it. */
export interface WrittenVariant {
  readonly kind: 'variant';
  readonly type: SchemaType;
  readonly name: string;
  readonly fields: WrittenFields;
}

/** The formatted source of a module exporting `const <constant> = <value>`. */
export function schemaModuleText(
  constant: string,
  value: Extract<WrittenValue, { kind: 'struct' }>,
): string {
  const types = [...new Set(typesIn(value))].sort(compareOrdered);
  const directive = spelledDirective('ImportDeclaration', "'/std/package'", types.join(', '));
  const text = `${directive.join('')}\n\nconst ${constant} = ${valueText(value, '')}\n`;
  return formatText(text) ?? unreachable('A schema module written from values parses.');
}

/**
 * `variant` as source on one line, named bare (`Git(…)`) where its enum is the type expected, for
 * an edit to place among a module's own lines without importing the enum.
 */
export function bareVariantText(variant: WrittenVariant): string {
  return variantText(variant, '', '');
}

/** `text` as the schema writes a String. */
export function writtenString(text: string): WrittenValue {
  return { kind: 'string', value: text };
}

/** `value` as source, its nested lines indented past `indent`. */
function valueText(value: WrittenValue, indent: string): string {
  switch (value.kind) {
    case 'string':
      return stringLiteralOf(value.value);
    case 'struct':
      return `${value.type}:${blockText(value.fields, `${indent}  `, (name) => name)}`;
    case 'variant':
      return variantText(value, `${value.type}.`, indent);
    case 'list':
      return `[${value.items.map((item) => valueText(item, indent)).join(', ')}]`;
    case 'map':
      return value.entries.length === 0
        ? '[:]'
        : blockText(value.entries, `${indent}  `, stringLiteralOf);
    default: {
      const unhandled: never = value;
      return unhandled;
    }
  }
}

/** `variant` as its call, after `qualifier`: its enum and a `.`, or nothing. */
function variantText(variant: WrittenVariant, qualifier: string, indent: string): string {
  const given = variant.fields.map(([name, field]) => `${name}: ${valueText(field, indent)}`);
  return `${qualifier}${variant.name}(${given.join(', ')})`;
}

/** The entries of an indented value, each on a line of its own at `indent`. */
function blockText(
  entries: readonly (readonly [string, WrittenValue])[],
  indent: string,
  keyText: (key: string) => string,
): string {
  return entries
    .map(([key, value]) => `\n${indent}${keyText(key)}: ${valueText(value, indent)}`)
    .join('');
}

function typesIn(value: WrittenValue): readonly SchemaType[] {
  switch (value.kind) {
    case 'string':
      return [];
    case 'struct':
    case 'variant':
      return [value.type, ...value.fields.flatMap(([, field]) => typesIn(field))];
    case 'list':
      return value.items.flatMap(typesIn);
    case 'map':
      return value.entries.flatMap(([, entry]) => typesIn(entry));
    default: {
      const unhandled: never = value;
      return unhandled;
    }
  }
}
