/**
 * The types only a parameter or a function type's item may write (§7.3, §6.4): `&T`, and words before
 * the item (`mut A`). `parseParameterType` is the one entry that allows them: a function type's
 * parameters, a declared parameter's type, and a tuple type's items, which `Fn<(&T,), R>` writes a
 * function type's parameters as (§6.4); the checker reports a tuple's anywhere else, since only
 * what the tuple is given to tells. A `&` starting a type anywhere else is still parsed, so the
 * tree shows what was written, but it is reported.
 */

import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { ReferenceType } from '../../../../syntax/types/passed-types.ts';
import { parserDiagnostics } from '../../../diagnostics.ts';
import type { Parser } from '../../../parser.ts';
import { parseParameterWords } from '../parameter-words.ts';
import { parseConditionType } from './conditions.ts';

/**
 * A parameter's or a tuple's item type: the one place where `&T` or words (`mut A`) are allowed,
 * else a whole condition (proposal 22, Rule 3), so a pattern's `(Int or None, String)` holds one.
 * A `&` item takes no words, which is reported where they stand.
 */
export function parseParameterType(parser: Parser): TypeNode {
  const { start } = parser.cursor.token.span;
  const words = parseParameterWords(parser);
  const item = parser.cursor.at('&') ? parseReferenceType(parser) : parseConditionType(parser);
  if (words === undefined) {
    return item;
  }
  if (item.kind === 'ReferenceType') {
    parser.report(parserDiagnostics.referenceWords(parser.textSpanOf(words.span)));
  }
  return { kind: 'WordedType', span: parser.spanFrom(start), words, item };
}

function parseReferenceType(parser: Parser): ReferenceType {
  const { start } = parser.cursor.advance().span;
  const referent = parser.type();
  return { kind: 'ReferenceType', span: parser.spanFrom(start), referent };
}

export function parseMisplacedReferenceType(parser: Parser): TypeNode {
  const reference = parseReferenceType(parser);
  parser.report(parserDiagnostics.misplacedReference(parser.textSpanOf(reference.span)));
  return reference;
}
