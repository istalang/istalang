/**
 * The parameter list lambdas and function declarations share (§6.1, §6.4): words, defaults, rest
 * parameters, reference types, which only a parameter's type may have (§7.3), and patterns that
 * take an argument apart. Their heads are read by ./heads.ts, their words by
 * ./parameter-words.ts.
 *
 * A parameter is a name, or a declaration target (§4.5) read by the pattern grammar, whose
 * `as name` names the whole. A bare name stays a name, never a one-name pattern: the parameter's
 * name has one home (syntax/expressions/index.ts). Whether a pattern can fail, and where a pattern
 * may stand at all, is the checker's to judge; only a rest parameter is a name by its syntax, as
 * `...` collects arguments into one value no pattern is written for.
 */

import type {
  Parameter,
  ParameterBinding,
} from '../../../syntax/expressions/closures/parameters.ts';
import { spreadOpener } from '../../../syntax/expressions/collections.ts';
import type { Pattern } from '../../../syntax/patterns/index.ts';
import type { Invalid } from '../../../syntax/tree/node.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import { unparenthesizedType } from '../../../syntax/types/readings.ts';
import type { SignatureTail, UsingClause } from '../../../syntax/types/signatures.ts';
import type { CursorKind } from '../../cursor/index.ts';
import { parserDiagnostics } from '../../diagnostics.ts';
import type { Parser } from '../../parser.ts';
import { parseDelimited } from '../layout/lists.ts';
import { parseParameterWords } from './parameter-words.ts';

/** What follows a signature's parameters: `using S as c` and `-> R`, each where written. */
export function parseSignatureTail(parser: Parser): SignatureTail {
  const using = parser.atWord('using') ? parseUsingClause(parser) : undefined;
  return { using, returnType: parser.cursor.eat('->') === undefined ? undefined : parser.type() };
}

/** `using{g: Graph}`, `using Ctx as c`, at its `using`. */
function parseUsingClause(parser: Parser): UsingClause {
  const { start } = parser.cursor.advance().span;
  const shape = parser.type();
  const alias = parser.cursor.eat('as') === undefined ? undefined : parser.identifier('a name');
  return { kind: 'UsingClause', span: parser.spanFrom(start), shape, alias };
}

/** `(a: Int, b = 1, Point{x, y}, ...rest: Array<T>)`, starting at the `(`. */
export function parseParameters(parser: Parser): readonly (Parameter | Invalid)[] {
  return parseDelimited(parser, '(', () => parseParameter(parser)).items;
}

function parseParameter(parser: Parser): Parameter {
  const { cursor } = parser;
  const { start } = cursor.token.span;
  const words = parseParameterWords(parser);
  const rest = cursor.eat(spreadOpener);
  if (words !== undefined && rest !== undefined) {
    parser.report(parserDiagnostics.misplacedParameterWords(parser.textSpanOf(words.span)));
  }
  const binding =
    rest === undefined && startsPattern(parser)
      ? bindingOf(parser.parameterPattern())
      : { name: parser.identifier('a parameter name'), pattern: undefined };
  const type = cursor.eat(':') === undefined ? undefined : parseTypeOfParameter(parser, words);
  const defaultValue = cursor.eat('=') === undefined ? undefined : parser.expression();
  const span = parser.spanFrom(start);
  const isRest = rest !== undefined;
  return {
    kind: 'Parameter',
    span,
    words,
    isRest,
    isImplicit: false,
    ...binding,
    type,
    defaultValue,
  };
}

/**
 * A parameter's type, after its `:`: words belong before the name, and a `&` parameter takes none,
 * so either is reported where it stands, keeping what was written in the tree.
 */
function parseTypeOfParameter(parser: Parser, words: Parameter['words']): TypeNode {
  const type = parser.parameterType();
  if (type.kind === 'WordedType') {
    parser.report(parserDiagnostics.misplacedParameterWords(parser.textSpanOf(type.words.span)));
  } else if (words !== undefined && unparenthesizedType(type).kind === 'ReferenceType') {
    parser.report(parserDiagnostics.referenceWords(parser.textSpanOf(words.span)));
  }
  return type;
}

/**
 * Whether a pattern, not a plain name, starts at the cursor: anything but a name, or a name a
 * struct pattern's `{`, a call pattern's `(`, a qualifier's `.` or type arguments' `<` follows on
 * its line.
 */
function startsPattern(parser: Parser): boolean {
  const { cursor } = parser;
  if (!cursor.at('identifier')) {
    return !missingParameterBefore.has(cursor.kind);
  }
  const next = cursor.kindAt(1);
  return (
    next === '.' || ((next === '{' || next === '(' || next === '<') && !cursor.startsLineInList(1))
  );
}

/** What stands where a parameter is missing: its list's end, or what follows a parameter's name. */
const missingParameterBefore: ReadonlySet<CursorKind> = new Set([',', ')', ':', '=', 'lineBreak']);

/**
 * A parameter's pattern split into the name of the whole, its `as` name, and what it takes apart.
 */
function bindingOf(pattern: Pattern): ParameterBinding {
  return pattern.kind === 'AsPattern'
    ? { name: pattern.name, pattern: pattern.pattern }
    : { name: undefined, pattern };
}
