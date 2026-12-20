/**
 * Type grammar (§4.1, §5.1): named and generic types, `T?`, tuples, function types (whose parameters
 * may end in a rest, `...A`), anonymous structs (mapped ones too, grammar/parts/types/structs.ts),
 * `any(X)`, `&T`, unions, meets and differences, literal types, associated types
 * (`Field<Int>.Data`), key types (`keyof(S)`, `S[K]`) and a type `match` case's type variables
 * (`infer T`). A condition is grammar/parts/types/conditions.ts's.
 *
 * Operators bind at four levels, as patterns' do (grammar/parts/types/levels.ts), loosest first:
 * `|` between a union's members, `&` between a meet's parts, `-`, grouping to the left, then the
 * postfix `?`, `.Name` and `[K]` (§4.2). A `-` starting a type is an integer literal's sign; after
 * a type it is the difference. A function type's return type is a whole type, so `fn() -> A | B`
 * returns the union. A literal type is a string, an integer, maybe negative, or a bool (§4.3), so
 * another literal is no type.
 *
 * `any` and `keyof` are written call-like, around one operand, or bare, binding tighter than every
 * type operator and looser than the postfix ones (§4.2). A bare `keyof` takes a type of the postfix
 * level, so `keyof S[K]` is `keyof(S[K])` and `keyof S | T` is `keyof(S) | T`. A bare `any` takes
 * the `&`-joined names after it as one unit, its `?` applying to the whole, since only resolution
 * tells a trait from a type: the checker's grouping function splits the unit. Each name takes the
 * `[K]` and `.Name` after it, which bind tighter than the unit, so `any X & T[K]` holds `T[K]`. A
 * `&` before anything but a name ends the unit, and is the meet's.
 *
 * Only a parameter's type may be a reference (§7.3) or write words (§6.4), which
 * parts/types/parameter-types.ts reads. Expressions follow the same rule for `&x` in call arguments.
 *
 * `T??` arrives as one `??` token and means `T?` twice. Fields of an anonymous struct, as the items
 * of every list in a type, are separated by `,` or line breaks (§2.1). A function type without `->`
 * returns unit, as `Setup<E> = async fn(async fn(E))` in §18 shows.
 */

import { spreadOpener } from '../../syntax/expressions/collections.ts';
import { headForms } from '../../syntax/tokens/words/head-forms.ts';
import { qualifiersOf } from '../../syntax/tokens/words/qualifiers.ts';
import type { TypeWord } from '../../syntax/tokens/words/type-words.ts';
import type { FunctionType, LiteralType, RestType, TypeNode } from '../../syntax/types/index.ts';
import { type TypeLevel, typeLevels } from '../../syntax/types/readings.ts';
import type { CursorKind } from '../cursor/index.ts';
import { parserDiagnostics } from '../diagnostics.ts';
import type { Parser } from '../parser.ts';
import { atPostfix, continues } from './layout/item-breaks.ts';
import { parseDelimited, parseEnclosed, parseGroup } from './layout/lists.ts';
import { parseSignatureTail } from './parts/functions.ts';
import { headAhead, parseHead } from './parts/heads.ts';
import { type Negatable, parseLiteral, parseNegativeLiteral } from './parts/literals.ts';
import { namedTypeFrom, parseQualifiedName } from './parts/names.ts';
import { parseCalledAnyType } from './parts/types/any-types.ts';
import { type BinderSite, parseConditionType, parseTypeBinder } from './parts/types/conditions.ts';
import { type LeveledParselet, leveledGrammar } from './parts/types/levels.ts';
import { parseOperands } from './parts/types/operands.ts';
import { parseMisplacedReferenceType, parseParameterType } from './parts/types/parameter-types.ts';
import { parseBraces } from './parts/types/structs.ts';
import { type StartParselets, type WordParselets, wordParseletAt } from './word-parselets.ts';

/** How a type starting at a token of some kind is parsed. */
type TypeParselet = (parser: Parser) => TypeNode;

/** Of the numbers, only an `Int` literal is a type, so a minus negates only an integer. */
const negatableIntegers: Negatable = {
  kinds: new Set(['integer']),
  expected: 'an integer after the minus',
};

const typeParselets: Partial<Record<CursorKind, TypeParselet>> = {
  identifier: parseWordType,
  '(': parseTupleType,
  fn: parseFunctionType,
  async: parseFunctionType,
  '{': parseStructType,
  struct: parseStructType,
  '&': parseMisplacedReferenceType,
  keyof: parseKeyofType,
  string: parseLiteralType,
  rawString: parseLiteralType,
  integer: parseLiteralType,
  true: parseLiteralType,
  false: parseLiteralType,
  '-': (parser) => literalType(parseNegativeLiteral(parser, negatableIntegers)),
  in: parseConditionType,
} satisfies StartParselets<TypeWord, TypeParselet>;

/**
 * Types a contextual word starts, when what follows it fits; undefined, with nothing consumed,
 * where the word is a type's name (syntax/tokens/index.ts).
 */
const wordParselets = {
  sendable: parseModifiedFunctionType,
  inert: parseModifiedFunctionType,
  live: parseModifiedFunctionType,
  ista: parseModifiedFunctionType,
  any: (parser) => {
    const next = parser.cursor.kindAt(1);
    if (next === '(') {
      return parseCalledAnyType(parser);
    }
    return next === 'identifier' || next === 'struct' ? parseBareAnyType(parser) : undefined;
  },
  infer: (parser) => (inferAhead(parser, 0) ? parseInferType(parser) : undefined),
  typeof: (parser) => (parser.cursor.kindAt(1) === '(' ? parseTypeofType(parser) : undefined),
  extends: parseRelationType,
  within: parseRelationType,
  exactly: parseRelationType,
} satisfies WordParselets<TypeWord, (parser: Parser) => TypeNode | undefined>;

const typeOperators: Partial<Record<CursorKind, LeveledParselet<TypeLevel, TypeNode>>> = {
  '|': { level: 'union', parse: parseUnionType },
  '&': { level: 'meet', parse: parseMeetType },
  '-': { level: 'difference', parse: parseDifferenceType },
  '?': { level: 'postfix', parse: parseOptionalType },
  '??': { level: 'postfix', parse: parseOptionalType },
  '.': { level: 'postfix', parse: parseMemberType },
  '[': { level: 'postfix', parse: parseIndexedType },
};

/** A type whose operators all bind at least as tightly as a level. */
const parseTypeAt = leveledGrammar(typeLevels, parsePrimaryType, typeOperators);

/** A type whose operators outside parentheses all bind at least as tightly as `minLevel`. */
export function parseType(parser: Parser, minLevel: TypeLevel = 'union'): TypeNode {
  return parseTypeAt(parser, minLevel);
}

function parsePrimaryType(parser: Parser): TypeNode {
  const parselet = typeParselets[parser.cursor.kind];
  return parselet === undefined
    ? (parseModifiedFunctionType(parser) ?? parser.missing('a type'))
    : parselet(parser);
}

/** `A | B | C`, at the first `|`: one node for every member. */
function parseUnionType(parser: Parser, first: TypeNode): TypeNode {
  const members = [first];
  while (parser.cursor.eat('|') !== undefined) {
    members.push(parseTypeAt(parser, 'meet'));
  }
  return { kind: 'UnionType', span: parser.spanFrom(parser.startOf(first)), members };
}

/** `A & B & C`, at the first `&`: one node for every part. */
function parseMeetType(parser: Parser, first: TypeNode): TypeNode {
  const parts = [first];
  while (parser.cursor.eat('&') !== undefined) {
    parts.push(parseTypeAt(parser, 'difference'));
  }
  return { kind: 'MeetType', span: parser.spanFrom(parser.startOf(first)), parts };
}

/** `A - P`, at the `-`; the loop at its level reads `A - B - C` as `(A - B) - C`. */
function parseDifferenceType(parser: Parser, of: TypeNode): TypeNode {
  parser.cursor.advance();
  const minus = parseTypeAt(parser, 'postfix');
  return { kind: 'DifferenceType', span: parser.spanFrom(parser.startOf(of)), of, minus };
}

function parseLiteralType(parser: Parser): TypeNode {
  return literalType(parseLiteral(parser));
}

function literalType(value: LiteralType['value']): TypeNode {
  return { kind: 'LiteralType', span: value.span, value };
}

/** A type a contextual word starts, or else a named type. */
function parseWordType(parser: Parser): TypeNode {
  return (
    (wordParseletAt(parser, wordParselets) ?? parseModifiedFunctionType)(parser) ??
    parseNamedType(parser)
  );
}

/**
 * A function type whose head starts with a modifier, which its head checks (`sendable fn`, and a
 * stray `shared fn`); undefined, with nothing consumed, where no head starts.
 */
function parseModifiedFunctionType(parser: Parser): TypeNode | undefined {
  return headAhead(parser)?.keyword === 'fn' ? parseFunctionType(parser) : undefined;
}

/** `T?`, and `T??`, which arrives as one token and means `T?` twice. */
function parseOptionalType(parser: Parser, inner: TypeNode): TypeNode {
  const token = parser.cursor.advance();
  const start = parser.startOf(inner);
  const once: TypeNode =
    token.kind === '??'
      ? { kind: 'OptionalType', span: parser.anchor({ start, end: token.span.start + 1 }), inner }
      : inner;
  return { kind: 'OptionalType', span: parser.spanFrom(start), inner: once };
}

/**
 * `.Data` after a type that isn't a plain path, `Field<Int>.Data`: its associated type. A path
 * reads its own dots (`T.Data`), so this follows type arguments or parentheses.
 */
function parseMemberType(parser: Parser, owner: TypeNode): TypeNode {
  parser.cursor.advance();
  const name = parser.identifier('an associated type name');
  return { kind: 'MemberType', span: parser.spanFrom(parser.startOf(owner)), owner, name };
}

/** `[K]` after a type, `S["region"]`: the type of the field the key names (§5.2). */
function parseIndexedType(parser: Parser, owner: TypeNode): TypeNode {
  const key = parseEnclosed(parser, '[', () => parser.type()).value;
  return { kind: 'IndexedType', span: parser.spanFrom(parser.startOf(owner)), owner, key };
}

/**
 * `keyof(S)`, or bare `keyof S`, at `keyof`: a bare one's type binds tighter than every type
 * operator (the banner). `keyof(A, B)` is reported, and a placeholder, which nothing reports again,
 * stands for its operands.
 */
function parseKeyofType(parser: Parser): TypeNode {
  const { start } = parser.cursor.advance().span;
  if (!parser.cursor.at('(')) {
    const owner = parseTypeAt(parser, 'postfix');
    return { kind: 'KeyofType', span: parser.spanFrom(start), form: 'bare', owner };
  }
  const operands = parseOperands(
    parser,
    start,
    () => parser.type(),
    (written) =>
      written.length === 0
        ? 'keyof(S)'
        : `keyof((${written.map((operand) => parser.textOfNode(operand)).join(', ')}))`,
  );
  const [only] = operands;
  const owner = operands.length === 1 && only !== undefined ? only : parser.placeholder();
  return { kind: 'KeyofType', span: parser.spanFrom(start), form: 'call', owner };
}

/**
 * `typeof(m.x.f)`, at `typeof` (§5.2): a qualified name, which the checker reads as far as it names
 * a value and the rest as that value's fields.
 */
function parseTypeofType(parser: Parser): TypeNode {
  const { start } = parser.cursor.advance().span;
  const path = parseEnclosed(parser, '(', () => parseQualifiedName(parser)).value;
  return { kind: 'TypeofType', span: parser.spanFrom(start), path };
}

/**
 * `infer T`, `infer T: X` or `infer T within U`, at `infer` (§4.6): its variable is a type binder.
 * Where it may stand is the checker's to judge.
 */
function parseInferType(parser: Parser): TypeNode {
  return inferTypeFrom(parser, parser.cursor.token.span.start, inferSite);
}

/** `...infer A`, at `...`: a pack's variable, `Fn`'s parameters as one tuple (§4.6, §8.1). */
function parsePackInferType(parser: Parser): TypeNode {
  const { start } = parser.cursor.advance().span;
  return inferTypeFrom(parser, start, packInferSite);
}

const inferSite: BinderSite = { kind: 'plain', named: 'a type variable' };
const packInferSite: BinderSite = { kind: 'pack', named: 'a type variable' };

/** The `infer` at the cursor, its binder `site`'s, its node spanning from `start`. */
function inferTypeFrom(parser: Parser, start: number, site: BinderSite): TypeNode {
  parser.cursor.advance();
  const parameter = parseTypeBinder(parser, site);
  return { kind: 'InferType', span: parser.spanFrom(start), parameter };
}

/** Whether `infer` and its variable's name stand `ahead` of the cursor. */
function inferAhead(parser: Parser, ahead: number): boolean {
  const { cursor } = parser;
  return (
    cursor.kindAt(ahead) === 'identifier' &&
    parser.textOf(cursor.peek(ahead)) === 'infer' &&
    cursor.kindAt(ahead + 1) === 'identifier'
  );
}

/**
 * `within Int?`, `extends C`, `exactly T` where a type stands, at the word (proposal 22, Rule 7);
 * undefined, nothing consumed, where no type follows the word, which then names a type.
 */
function parseRelationType(parser: Parser): TypeNode | undefined {
  const next = parser.cursor.kindAt(1);
  return next === 'identifier' || typeParselets[next] !== undefined
    ? parseConditionType(parser)
    : undefined;
}

/**
 * `<A, B>`, starting at the `<`: each argument a whole condition (proposal 22, Rule 3), so
 * `Box<None or extends Point>` holds one, and `Array<Int>` its type as written.
 */
export function parseTypeArguments(parser: Parser): readonly TypeNode[] {
  return parseDelimited(parser, '<', () =>
    parser.cursor.at(spreadOpener) && inferAhead(parser, 1)
      ? parsePackInferType(parser)
      : parseConditionType(parser),
  ).items;
}

function parseNamedType(parser: Parser): TypeNode {
  const path = parseQualifiedName(parser);
  const typeArguments = atPostfix(parser, '<') ? parseTypeArguments(parser) : [];
  return namedTypeFrom(parser, path, typeArguments);
}

/** `()`, `(A,)` and `(A, B)` are tuples, whose items may be `&T` (the banner); `(A)` groups. */
function parseTupleType(parser: Parser): TypeNode {
  return parseGroup<TypeNode, TypeNode>(parser, () => parseParameterType(parser), {
    tuple: (span, elements) => ({ kind: 'TupleType', span, elements }),
    grouped: (span, inner) => {
      if (inner.kind === 'ReferenceType') {
        parser.report(parserDiagnostics.misplacedReference(parser.textSpanOf(inner.span)));
      } else if (inner.kind === 'WordedType') {
        parser.report(
          parserDiagnostics.misplacedParameterWords(parser.textSpanOf(inner.words.span)),
        );
      }
      return { kind: 'ParenthesizedType', span, inner };
    },
  });
}

/** `fn(A) -> R`, `async fn(A) -> R`, each maybe `sendable` or `inert`, at its head. */
function parseFunctionType(parser: Parser): TypeNode {
  const { cursor } = parser;
  const { start } = cursor.token.span;
  const qualifiers = qualifiersOf(parseHead(parser, headForms.functionType));
  const parameters = parseParameterTypes(parser);
  const tail = parseSignatureTail(parser);
  if (tail.using?.alias !== undefined) {
    parser.report(parserDiagnostics.namedTypeContext(parser.textSpanOf(tail.using.alias.span)));
  }
  return { kind: 'FunctionType', span: parser.spanFrom(start), qualifiers, parameters, ...tail };
}

/** `(A, &B)` or `(A, ...B)`: a function type's parameter types. */
function parseParameterTypes(parser: Parser): FunctionType['parameters'] {
  if (!parser.cursor.at('(')) {
    parser.reportExpected("'('");
    return [];
  }
  return parseDelimited(parser, '(', () =>
    parser.cursor.at(spreadOpener) ? parseRestType(parser) : parser.parameterType(),
  ).items;
}

/** `...A`: the rest of a function type's parameters, an array or a pack (§6.1, §8.1). */
function parseRestType(parser: Parser): RestType {
  const { start } = parser.cursor.advance().span;
  const type = inferAhead(parser, 0)
    ? inferTypeFrom(parser, parser.cursor.token.span.start, packInferSite)
    : parser.type();
  return { kind: 'RestType', span: parser.spanFrom(start), type };
}

/**
 * Bare `any X` or `any A & B`, at `any`: the unit, its first operand and each `&`-joined name after
 * it (the banner). `?` after it applies to the whole, so `any X?` is `any(X)?`.
 */
function parseBareAnyType(parser: Parser): TypeNode {
  const { start } = parser.cursor.advance().span;
  const operands = [parseAnyOperand(parser)];
  for (let name = joinedName(parser); name !== undefined; name = joinedName(parser)) {
    operands.push(name);
  }
  return { kind: 'AnyType', span: parser.spanFrom(start), form: 'bare', operands };
}

/**
 * `& Name` going on with a bare `any`'s unit, at the `&`: the name; undefined, reading nothing,
 * where the `&` is the meet's, before anything else or on an item's next line.
 */
function joinedName(parser: Parser): TypeNode | undefined {
  if (!(continues(parser) && parser.cursor.at('&') && parser.cursor.kindAt(1) === 'identifier')) {
    return undefined;
  }
  return parser.speculate(() => {
    parser.cursor.advance();
    const type = parseWordType(parser);
    return type.kind === 'NamedType' ? withUnitPostfixes(parser, type) : undefined;
  });
}

/** The first operand a bare `any` takes: a trait, a shape's name, or a struct type's braces. */
function parseAnyOperand(parser: Parser): TypeNode {
  return parser.cursor.at('struct')
    ? parseBraces(parser)
    : withUnitPostfixes(parser, parseNamedType(parser));
}

/** The postfix operators binding tighter than a bare `any`'s unit: all but `?`, which spans it. */
const unitPostfixes: ReadonlySet<CursorKind> = new Set(
  Object.entries(typeOperators).flatMap(([kind, operator]) =>
    operator.level === 'postfix' && kind !== '?' && kind !== '??' ? [kind as CursorKind] : [],
  ),
);

/**
 * `name` of a bare `any`'s unit with the postfix operators after it that bind tighter than the
 * unit, `S[K]` and `.Name` (the banner): `any X & T[K]` holds `T[K]`.
 */
function withUnitPostfixes(parser: Parser, name: TypeNode): TypeNode {
  let node = name;
  for (
    let postfix = unitPostfixAt(parser);
    postfix !== undefined;
    postfix = unitPostfixAt(parser)
  ) {
    node = postfix.parse(parser, node);
  }
  return node;
}

/** The postfix operator binding tighter than a bare `any`'s unit next, on the item's line. */
function unitPostfixAt(parser: Parser): LeveledParselet<TypeLevel, TypeNode> | undefined {
  const { kind } = parser.cursor;
  return unitPostfixes.has(kind) && continues(parser) ? typeOperators[kind] : undefined;
}

/** `{ a: A, b: B }`, or the same after `struct`. */
function parseStructType(parser: Parser): TypeNode {
  return parseBraces(parser);
}
