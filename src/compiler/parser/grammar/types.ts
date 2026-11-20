/**
 * Type grammar (§4.1, §5.1): named and generic types, `T?`, tuples, function types (whose parameters
 * may end in a rest, `...A`), anonymous structs (mapped ones too, grammar/parts/structs.ts),
 * `any(X)`, `&T`, unions, meets and differences, literal types, associated types
 * (`Field<Int>.Data`), key types (`keyof(S)`, `S[K]`) and a type `match` case's type variables
 * (`infer T`). What follows `is` is grammar/parts/constraints.ts's.
 *
 * Operators bind at four levels, as patterns' do (grammar/parts/levels.ts), loosest first: `|`
 * between a union's members, `&` between a meet's parts, `-`, grouping to the left, then the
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
 * Only a parameter's type may be a reference (§7.3), and `parseParameterType` is the one entry that
 * allows it: a function type's parameters, and a tuple type's items, which `Fn<(&T,), R>` writes a
 * function type's parameters as (§6.4); the checker reports a tuple's anywhere else, since only
 * what the tuple is given to tells. A `&` starting a type anywhere else is still parsed, so the
 * tree shows what was written, but it is reported. Expressions follow the same rule for `&x` in
 * call arguments.
 *
 * `T??` arrives as one `??` token and means `T?` twice. Fields of an anonymous struct, as the items
 * of every list in a type, are separated by `,` or line breaks (§2.1). A function type without `->`
 * returns unit, as `Setup<E> = async fn(async fn(E))` in §18 shows.
 */

import type { TypeParameter } from '../../syntax/declarations/index.ts';
import type { TypeWord } from '../../syntax/tokens/grammar-words.ts';
import { headForms, qualifiersOf } from '../../syntax/tokens/modifiers.ts';
import type { Invalid } from '../../syntax/tree/node.ts';
import {
  type FunctionType,
  type LiteralType,
  type ReferenceType,
  type RestType,
  type TypeLevel,
  type TypeNode,
  typeLevels,
} from '../../syntax/types/index.ts';
import type { CursorKind } from '../cursor/index.ts';
import { parseDelimited, parseEnclosed, parseGroup } from '../cursor/recovery.ts';
import { parserDiagnostics } from '../diagnostics.ts';
import { atPostfix, continues } from '../layout/item-breaks.ts';
import type { Parser } from '../parser.ts';
import {
  parseConstraints,
  parseStructConstraint,
  parseTraitsOfAny,
  traitOnly,
} from './parts/constraints.ts';
import { headAhead, parseHead } from './parts/heads.ts';
import { type LeveledParselet, leveledGrammar } from './parts/levels.ts';
import { type Negatable, parseLiteral, parseNegativeLiteral } from './parts/literals.ts';
import { namedTypeFrom, parseQualifiedName } from './parts/names.ts';
import { spreadOpener } from './parts/spreads.ts';
import { afterStructKeyword, parseFieldEntries } from './parts/structs.ts';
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
  integer: parseLiteralType,
  true: parseLiteralType,
  false: parseLiteralType,
  '-': (parser) => literalType(parseNegativeLiteral(parser, negatableIntegers)),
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
  infer: (parser) =>
    parser.cursor.kindAt(1) === 'identifier' ? parseInferType(parser) : undefined,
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

/** A parameter's type: the one place where `&T` is allowed. */
export function parseParameterType(parser: Parser): TypeNode {
  return parser.cursor.at('&') ? parseReferenceType(parser) : parser.type();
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
 * The operands `parseOperand` reads between a call-like type operator's parentheses, at the `(`.
 * Other than one is reported from `start`, its word, suggesting what `suggest` makes of them.
 */
function parseOperands<Operand>(
  parser: Parser,
  start: number,
  parseOperand: () => Operand,
  suggest: (operands: readonly (Operand | Invalid)[]) => string,
): readonly (Operand | Invalid)[] {
  const operands = parseDelimited(parser, '(', parseOperand).items;
  if (operands.length !== 1) {
    parser.report(
      parserDiagnostics.operatorOperands(parser.textSpanFrom(start), suggest(operands)),
    );
  }
  return operands;
}

/**
 * `infer T`, or `infer T is C & D`, at `infer` (§4.6): its variable is a type parameter, whose
 * constraints are read as any type parameter's are. Where it may stand is the checker's to judge.
 */
function parseInferType(parser: Parser): TypeNode {
  const { start } = parser.cursor.advance().span;
  const name = parser.identifier('a type variable');
  const constraints = parser.cursor.eat('is') === undefined ? [] : parseConstraints(parser);
  const parameter: TypeParameter = {
    kind: 'TypeParameter',
    variance: undefined,
    span: parser.spanFrom(parser.startOf(name)),
    isPack: false,
    name,
    memberOf: undefined,
    constraints,
    defaultType: undefined,
  };
  return { kind: 'InferType', span: parser.spanFrom(start), parameter };
}

/** `<A, B>`, starting at the `<`. */
export function parseTypeArguments(parser: Parser): readonly TypeNode[] {
  return parseDelimited(parser, '<', () => parser.type()).items;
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
  const returnType = cursor.eat('->') === undefined ? undefined : parser.type();
  return { kind: 'FunctionType', span: parser.spanFrom(start), qualifiers, parameters, returnType };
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
  const type = parser.type();
  return { kind: 'RestType', span: parser.spanFrom(start), type };
}

/**
 * `any(X)` or `any(A & B)`, at `any`: the traits its one operand joins by `&`, read as constraints
 * after `is` are (grammar/parts/constraints.ts). `any(A, B)` is reported, and read as `any(A & B)`.
 */
function parseCalledAnyType(parser: Parser): TypeNode {
  const { start } = parser.cursor.advance().span;
  const operands = parseOperands(
    parser,
    start,
    () => parseTraitsOfAny(parser),
    (given) => {
      const written = given.flat().map((trait) => parser.textOfNode(trait));
      return `any(${written.length === 0 ? 'X' : written.join(' & ')})`;
    },
  );
  const traits = operands.flat();
  return {
    kind: 'AnyType',
    span: parser.spanFrom(start),
    form: 'call',
    traits: traits.length === 0 ? [parser.placeholder()] : traits,
  };
}

/**
 * Bare `any X` or `any A & B`, at `any`: the unit, its first trait and each `&`-joined name after
 * it (the banner). `?` after it applies to the whole, so `any X?` is `any(X)?`.
 */
function parseBareAnyType(parser: Parser): TypeNode {
  const { start } = parser.cursor.advance().span;
  const traits = [parseAnyTrait(parser)];
  for (let name = joinedName(parser); name !== undefined; name = joinedName(parser)) {
    traits.push(name);
  }
  return { kind: 'AnyType', span: parser.spanFrom(start), form: 'bare', traits };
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

/**
 * The first trait a bare `any` takes. A struct constraint there is read whole, so recovery goes on
 * past it, then reported as one inside `any(…)` is (`traitOnly`).
 */
function parseAnyTrait(parser: Parser): TypeNode {
  return traitOnly(
    parser,
    parser.cursor.at('struct')
      ? parseStructConstraint(parser)
      : withUnitPostfixes(parser, parseNamedType(parser)),
  );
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
  const { start } = parser.cursor.token.span;
  return afterStructKeyword(parser, () => {
    const fields = parseFieldEntries(parser).value;
    return { kind: 'StructType', span: parser.spanFrom(start), fields };
  });
}

function parseReferenceType(parser: Parser): ReferenceType {
  const { start } = parser.cursor.advance().span;
  const referent = parser.type();
  return { kind: 'ReferenceType', span: parser.spanFrom(start), referent };
}

function parseMisplacedReferenceType(parser: Parser): TypeNode {
  const reference = parseReferenceType(parser);
  parser.report(parserDiagnostics.misplacedReference(parser.textSpanOf(reference.span)));
  return reference;
}
