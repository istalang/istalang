/**
 * Type parameters (§8.1, §8.2, §5.3): `<T, U>`, each a type binder (grammar/parts/types/
 * conditions.ts), with a condition (`T is Sendable & Comparable`, `S in Status`), a default (`E =
 * Error`), a pack of types (`...A`) and a variance written first (`gives T`, `takes T`).
 *
 * A member parameter's default, one of the union's members (`Kind in Mark = "simple"`), is the
 * checker's to judge.
 */

import type { TypeParameters } from '../../../syntax/declarations/binders.ts';
import type { Parser } from '../../parser.ts';
import { parseDelimited } from '../layout/lists.ts';
import { type BinderSite, parseTypeBinder } from '../parts/types/conditions.ts';

const typeParameter: BinderSite = {
  named: 'a type parameter',
  isParameter: true,
  isKey: false,
  takesColon: true,
};

/** `<…>` after a declaration's name, or none. */
export function parseTypeParameters(parser: Parser): TypeParameters {
  return parser.cursor.at('<')
    ? parseDelimited(parser, '<', () => parseTypeBinder(parser, typeParameter)).items
    : [];
}
