/**
 * Function declarations (§5.2, §6.1, §6.2, §8.2): top-level and local functions, getters
 * (`fn get full(self: Person)`), static functions declared on a type (`fn Duration.zero()`), trait
 * requirements, and extern functions. An unmarked async one with no type parameters is generic over
 * its mark, and one whose body reads `__caller` takes a context holding it, both of which the
 * parser adds (implicit-marks.ts, implicit-contexts.ts).
 *
 * `get` makes a getter only before a name, since `fn get(`, `fn get<` and `fn get.` name a function
 * `get`, and nothing else may follow a function's name. A trait requires a field instead, which a
 * getter meets, an extern's code is the host's, and a static function is read on no value, so
 * `get` on any of them is reported but kept; a local getter is a misplaced item (syntax/items.ts).
 *
 * A header may stand alone: binding its annotation decides if it is a function alias. A trait
 * requirement may also omit its body, and the host supplies an extern's implementation. A body written on
 * an extern function is reported but kept, so the tree shows what was written. A function's
 * docstring is the first line of its body, or the line below a function without one (§2.3).
 *
 * A function's own span covers its header, docstring included; its body, which the tree holds
 * apart, follows it, as a segment of its own for a module's or a trait's function
 * (syntax/tree/positions.ts).
 */

import type { Span } from '../../../../foundation/text/span.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Block } from '../../../syntax/statements/index.ts';
import { headForms } from '../../../syntax/tokens/words/head-forms.ts';
import { qualifiersOf } from '../../../syntax/tokens/words/qualifiers.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import { type MisplacedGetter, parserDiagnostics } from '../../diagnostics.ts';
import type { Parser } from '../../parser.ts';
import { parseDocstringBelow } from '../layout/bodies.ts';
import { documentedBy, type WithDocstring } from '../layout/docstrings.ts';
import { parseDocumentedStatementBody } from '../parts/bodies/blocks.ts';
import { parseParameters, parseSignatureTail } from '../parts/functions.ts';
import { parseFunctionHead } from '../parts/heads.ts';
import { contextPlace, implicitContext } from '../parts/implicit-contexts.ts';
import { withImplicitMark } from './implicit-marks.ts';
import { parseTypeParameters } from './type-parameters.ts';

/** Where a function is declared: a module's or a block's item, or a trait's requirement. */
type FunctionPlace = 'item' | 'trait';

/** What a function's body may be: required, optional, or one the host stands in for. */
type FunctionForm = 'defined' | 'requirement' | 'extern';

/** A function declaration in `place`, at its head. */
export function parseFunction(parser: Parser, place: FunctionPlace): FunctionDeclaration {
  const { cursor } = parser;
  const { start } = cursor.token.span;
  const { modifiers, mark } = parseFunctionHead(
    parser,
    headForms[place === 'item' ? 'function' : 'requirement'],
  );
  const isExtern = modifiers.extern !== undefined;
  const form = formOf(place, isExtern);
  const getter = parseGetterWord(parser);
  const { owner, name } = parseFunctionName(parser);
  const misplaced = getter === undefined ? undefined : misplacedGetterIn(form, owner);
  if (getter !== undefined && misplaced !== undefined) {
    parser.report(parserDiagnostics.misplacedGetter(getter, misplaced));
  }
  const qualifiers = qualifiersOf(modifiers);
  const isLocal = place === 'item' && !parser.isModuleItem(start);
  const { typeParameters, mark: headMark } = withImplicitMark(parser, {
    qualifiers,
    mark,
    typeParameters: parseTypeParameters(parser),
    isExtern,
    isLocal,
    name,
  });
  const hasParameters = cursor.at('(');
  const parameters = hasParameters ? parseParameters(parser) : missingParameters(parser);
  const contextAt = hasParameters ? contextPlace(parser, { isExtern, isLocal }) : undefined;
  const tail = parseSignatureTail(parser);
  const { value: body, doc, headerEnd } = parseFunctionBody(parser, form, start);
  const declaration: FunctionDeclaration = {
    kind: 'FunctionDeclaration',
    span: parser.anchor({ start, end: Math.max(start, headerEnd) }),
    isConfined: modifiers.confined !== undefined,
    isExtern,
    isGetter: getter !== undefined,
    qualifiers,
    mark: headMark,
    owner,
    name,
    typeParameters,
    parameters,
    context: implicitContext(parser, contextAt, { using: tail.using, body }),
    ...tail,
    ...documentedBy(doc),
  };
  if (body !== undefined) {
    parser.bodies.add(declaration, body);
  }
  return declaration;
}

function formOf(place: FunctionPlace, isExtern: boolean): FunctionForm {
  if (place === 'trait') {
    return 'requirement';
  }
  return isExtern ? 'extern' : 'defined';
}

/** A module's or a block's function, defined or extern. */
export function parseItemFunction(parser: Parser): FunctionDeclaration {
  return parseFunction(parser, 'item');
}

/** `get` before a name, making the function a getter (§5.2): where it is written, if it is. */
function parseGetterWord(parser: Parser): Span | undefined {
  return parser.atWord('get') && parser.cursor.kindAt(1) === 'identifier'
    ? parser.cursor.advance().span
    : undefined;
}

/** What a function of `form`, a static one where it has an `owner`, is when it can't be a getter. */
function misplacedGetterIn(
  form: FunctionForm,
  owner: Identifier | undefined,
): MisplacedGetter | undefined {
  // A trait's requirement may be a getter: a getter requirement (proposal 22, Rule 1).
  if (form === 'extern') {
    return form;
  }
  return owner === undefined ? undefined : 'static';
}

/** `name`, or `Type.name` for a static function. */
function parseFunctionName(parser: Parser): {
  owner: Identifier | undefined;
  name: Identifier;
} {
  const { cursor } = parser;
  const first = parser.identifier('a function name');
  if (!(cursor.at('.') && cursor.kindAt(1) === 'identifier')) {
    return { owner: undefined, name: first };
  }
  cursor.advance();
  return { owner: first, name: parser.identifier('a function name') };
}

function missingParameters(parser: Parser): [] {
  parser.reportExpected("'('");
  return [];
}

/**
 * The body after `:`, if any, the function's docstring, first in the body or on the line after a
 * function without one (§2.3), and where its header ends: before the body. A missing body is reported
 * by checking once the declaration's role and annotations have resolved.
 */
function parseFunctionBody(
  parser: Parser,
  form: FunctionForm,
  start: number,
): WithDocstring<Block | undefined> & { readonly headerEnd: number } {
  const colon = parser.cursor.eat(':');
  if (colon === undefined) {
    const doc = parseDocstringBelow(parser, start);
    return { value: undefined, doc, headerEnd: parser.cursor.previousEnd };
  }
  const documented = parseDocumentedStatementBody(parser, start, (parse) =>
    parser.inFunctionBody(start, parse),
  );
  if (form === 'extern') {
    parser.report(parserDiagnostics.externWithBody(parser.textSpanOf(documented.value.span)));
  }
  return documented;
}
