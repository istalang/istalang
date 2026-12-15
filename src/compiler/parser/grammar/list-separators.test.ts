/**
 * ',' as the one list separator (proposal 5 §4): every list in §4's table parses with ',' to its
 * tree. What separators a program may write, and the errors of the wrong one, are conformance
 * tests (test/conformance/02-lexical-structure/01-source-text/).
 */

import { describe, expect, it } from 'vitest';
import {
  condition,
  declaredField,
  dumpClean,
  fieldEntry,
  int,
  lines,
  moduleOf,
  named,
  part,
  typeBinder,
} from '../parse.test-kit.ts';

const string = named('String');
const float = named('Float');

describe('every list in §4 separates its items with ","', () => {
  it.each([
    [
      'anonymous struct type { sku: String, qty: Int }',
      'type' as const,
      '{ sku: String, qty: Int }',
      `(Fields [${fieldEntry('sku', string)} ${fieldEntry('qty', int)}])`,
    ],
    [
      'struct declaration in braces: struct Req { id: Int, value: String }',
      'module' as const,
      'struct Req { id: Int, value: String }',
      moduleOf(
        `(StructDeclaration Req [] [${declaredField('id', int)} ${declaredField('value', string)}] [])`,
      ),
    ],
    [
      'struct declaration with defaults in braces: struct Retry { times: Int = 3, backoff = times * 2 }',
      'module' as const,
      'struct Retry { times: Int = 3, backoff = times * 2 }',
      moduleOf(
        `(StructDeclaration Retry [] [${declaredField('times', int, '3')} ${declaredField('backoff', '_', '(Binary times * 2)')}] [])`,
      ),
    ],
    [
      'struct declaration with associated type in braces: struct Cell<T> { value: T, type Data = Array<T> }',
      'module' as const,
      'struct Cell<T> { value: T, type Data = Array<T> }',
      moduleOf(
        `(StructDeclaration Cell [${typeBinder('T')}] [${declaredField('value', named('T'))}] [(AssociatedType Data (NamedType [Array] [${named('T')}]))])`,
      ),
    ],
    [
      'enum declaration in braces: enum Color { Red, Green, Blue }',
      'module' as const,
      'enum Color { Red, Green, Blue }',
      moduleOf(
        '(EnumDeclaration Color [] [(Variant Red []) (Variant Green []) (Variant Blue [])] [])',
      ),
    ],
    [
      'variant fields in parentheses: Rejected(by: String, reason: String)',
      'module' as const,
      'enum Decision { Rejected(by: String, reason: String), Expired }',
      moduleOf(
        `(EnumDeclaration Decision [] [(Variant Rejected [${declaredField('by', string)} ${declaredField('reason', string)}]) (Variant Expired [])] [])`,
      ),
    ],
    [
      'trait members in braces: trait Shape { fn area(self: Self) -> Float, type Unit }',
      'module' as const,
      'trait Shape { fn area(self: Self) -> Float, type Unit }',
      moduleOf(
        `(TraitDeclaration Shape [] [(FunctionDeclaration _ area [] [(Parameter _ self _ ${named('Self')} _)] ${float} _) (RequiredAssociatedType ${typeBinder('Unit')})])`,
      ),
    ],
    [
      'shape entries: { title: String, [_]: Stringable }',
      'module' as const,
      'fn f<S: { title: String, [_]: Stringable }>(s: S): ()',
      moduleOf(
        `(FunctionDeclaration _ f [${typeBinder('S', condition(part('_', `(Fields [${fieldEntry('title', string)} (FieldEntry (OtherFields) ${condition(part('_', named('Stringable')))})])`)))}] [(Parameter _ s _ ${named('S')} _)] _ (Block [(ExpressionStatement (Tuple []))]))`,
      ),
    ],
    [
      'mapped struct type entries: { id: String, [F in keyof(S)]: S[F].Data }',
      'type' as const,
      '{ id: String, [F in keyof(S)]: S[F].Data }',
      `(Fields [${fieldEntry('id', string)} (MappedField ${typeBinder('F', condition(part('in', `(KeyofType call ${named('S')})`)))} (MemberType (IndexedType ${named('S')} ${named('F')}) Data))])`,
    ],
    [
      'fields, variants and trait members on one line of an indented body',
      'module' as const,
      lines(
        'struct Req:',
        '  id: Int, value: String',
        'enum Color:',
        '  Red, Green, Blue',
        'trait Shape:',
        '  fn area(self: Self) -> Float, type Unit',
      ),
      moduleOf(
        `(StructDeclaration Req [] [${declaredField('id', int)} ${declaredField('value', string)}] [])`,
        '(EnumDeclaration Color [] [(Variant Red []) (Variant Green []) (Variant Blue [])] [])',
        `(TraitDeclaration Shape [] [(FunctionDeclaration _ area [] [(Parameter _ self _ ${named('Self')} _)] ${float} _) (RequiredAssociatedType ${typeBinder('Unit')})])`,
      ),
    ],
  ])('parses %s', (_name, category, text, expectedTree) => {
    expect(dumpClean(category, text)).toBe(expectedTree);
  });
});
