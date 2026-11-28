/**
 * The expression that writes one part of a literal value (§3.2, §3.3, §5.3), found by the steps of
 * a data path (foundation/language/values/constant-data.ts): what a diagnostic about a part of a
 * constant points at. Only what a literal spells out is followed (a struct literal's or indented
 * value's fields, a map's quoted keys and their values, an array's items, a variant call's arguments by name or
 * position); a part reached any other way, through another constant or a default, is written by
 * the nearest expression found on the way.
 */

import type { DataPath, DataStep } from '../../../../foundation/language/values/constant-data.ts';
import type { CallArgument } from '../calls/index.ts';
import type { MapLiteral, Spread } from '../collections.ts';
import type { IndentedEntry } from '../indented-values/index.ts';
import { type Expression, unparenthesized } from '../index.ts';
import type { StructLiteral } from '../structs/index.ts';

/** The expression writing the part of `expression`'s value at `path`, or the nearest one found. */
export function writtenPart(expression: Expression, path: DataPath): Expression {
  let written = expression;
  for (const step of path) {
    const part = writtenStep(unparenthesized(written), step);
    if (part === undefined) {
      return written;
    }
    written = part;
  }
  return written;
}

function writtenStep(expression: Expression, step: DataStep): Expression | undefined {
  switch (expression.kind) {
    case 'StructLiteral':
      return step.kind === 'field' ? fieldIn(expression.items, step.name) : undefined;
    case 'IndentedValue':
      return entryIn(expression.entries, step);
    case 'MapLiteral':
      return step.kind === 'entry' || step.kind === 'key'
        ? mapPartIn(expression.entries, step)
        : undefined;
    case 'ArrayLiteral':
      return step.kind === 'item' ? itemExpression(expression.elements[step.index]) : undefined;
    case 'Call':
      return step.kind === 'variantField' ? argumentIn(expression.arguments, step) : undefined;
    default:
      return undefined;
  }
}

function fieldIn(
  items: readonly (StructLiteral['items'][number] | IndentedEntry)[],
  name: string,
): Expression | undefined {
  for (const item of items) {
    if (item.kind === 'FieldInitializer' && item.name.text === name) {
      return item.value ?? item.name;
    }
  }
  return undefined;
}

function entryIn(entries: readonly IndentedEntry[], step: DataStep): Expression | undefined {
  switch (step.kind) {
    case 'field':
      return fieldIn(entries, step.name);
    case 'entry':
    case 'key':
      for (const entry of entries) {
        if (entry.kind === 'QuotedEntry' && entry.key.value === step.key) {
          return step.kind === 'key' ? entry.key : entry.value;
        }
      }
      return undefined;
    case 'item': {
      const items = entries.flatMap((entry) =>
        entry.kind === 'IndentedItem' ? [entry.value] : [],
      );
      return itemExpression(items[step.index]);
    }
    case 'variantField':
      return undefined;
    default: {
      const unhandled: never = step;
      return unhandled;
    }
  }
}

function argumentIn(
  callArguments: readonly CallArgument[],
  { name, position }: Extract<DataStep, { kind: 'variantField' }>,
): Expression | undefined {
  const positional: Expression[] = [];
  for (const argument of callArguments) {
    if (argument.kind === 'NamedArgument') {
      if (argument.name.text === name) {
        return argument.value;
      }
    } else if (argument.kind !== 'Spread') {
      positional.push(argument);
    }
  }
  return positional[position];
}

function mapPartIn(
  entries: MapLiteral['entries'],
  { kind, key }: Extract<DataStep, { kind: 'entry' | 'key' }>,
): Expression | undefined {
  for (const entry of entries) {
    if (entry.kind === 'MapEntry') {
      const written = unparenthesized(entry.key);
      if (written.kind === 'StringLiteral' && written.value === key) {
        return kind === 'key' ? entry.key : entry.value;
      }
    }
  }
  return undefined;
}

/** An item that writes a value of its own: not a spread. */
function itemExpression(item: Expression | Spread | undefined): Expression | undefined {
  return item?.kind === 'Spread' ? undefined : item;
}
