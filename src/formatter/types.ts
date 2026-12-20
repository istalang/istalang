/**
 * Types and conditions (spec §4.1, §5.1, §8.1; proposal 22). Braces print `struct` only where
 * their site doesn't already make them what they are (`siteOf`): never where a type stands,
 * since there `struct` before `{` changes nothing (§5.2) and the indented field block under a field
 * is sugar for the same type; where a condition stands, before a struct type, the site read with
 * each part's printed relation. A condition prints in canonical form as checking tells it
 * (`Printer.facts.conditions`, proposal 22, decision 23): each part's relation, bare where that
 * reads the same, and its alternatives joined by `|`, its parts by `&` where all are bare (an
 * operand binding looser parenthesized), else by `or` and `and`; a condition it wasn't told of
 * prints as written. An entry's condition follows its `:`. A
 * mapped entry prints its key as any type binder does, `[F in keyof(S)]: T` (§5.2). A type
 * `match`'s cases stand on lines of their own, as a `match` expression's do; a case's type follows
 * its colon on the same line while it fits, indented below otherwise (§4.6).
 *
 * `any` and `keyof` print call-like, the canonical form (§4.2): a bare `keyof S` as `keyof(S)`, a
 * bare `any` as its grouping (`Printer.facts.anyGroupings`) tells, `any X & T` as `any(X) & T`, put in
 * parentheses under `?` or `-`, which bind tighter than `&`, so `any X & T?` is `(any(X) & T)?`,
 * laid out as written parentheses are, so the output formats again unchanged. A
 * bare `any` of one name groups alone; one whose grouping wasn't told keeps its names as written.
 * Every other parenthesis is the writer's, kept as written.
 */

import { builders } from 'prettier/doc';
import { functionWords } from '../compiler/syntax/declarations/functions.ts';
import { modifiersText } from '../compiler/syntax/tokens/words/modifiers.ts';
import { parameterWordsText } from '../compiler/syntax/tokens/words/parameter-words.ts';
import type { AnyType } from '../compiler/syntax/types/any-types.ts';
import { canonicalRelationOf } from '../compiler/syntax/types/canonical-conditions.ts';
import {
  type ConditionNode,
  type ConditionPartNode,
  type ConditionRelation,
  type ConditionTerm,
  fieldsMarkOf,
  siteOf,
} from '../compiler/syntax/types/conditions.ts';
import type { TypeNode, TypePart } from '../compiler/syntax/types/index.ts';
import {
  bindsLooser,
  isPackInfer,
  type TypeLevel,
  typeLevelOf,
} from '../compiler/syntax/types/readings.ts';
import type { SignatureTail } from '../compiler/syntax/types/signatures.ts';
import { selfType } from '../foundation/language/well-known/index.ts';
import { annotated, indentedBody } from './layout/bodies.ts';
import {
  angled,
  bracketed,
  enclosed,
  enclosedDoc,
  fieldList,
  parenthesized,
  qualified,
  tupleList,
} from './layout/lists.ts';
import type { Printer, Printers } from './printer.ts';

const { group, indent, join, line } = builders;

type TypeKind = Exclude<TypeNode | TypePart, { kind: 'Missing' | 'Invalid' }>;

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
export const typePrinters: Printers<TypeKind> = {
  NamedType: (printer, node) => [
    qualified(printer, node.path),
    angled(printer, node.typeArguments),
  ],
  OptionalType: (printer, node) => [operandTighterThanDifference(printer, node.inner), '?'],
  TupleType: (printer, node) => tupleList(printer, node, node.elements),
  ParenthesizedType: (printer, node) => enclosed(printer, node, ['(', ')'], node.inner),
  FunctionType: (printer, node) => [
    modifiersText(node.qualifiers),
    'fn',
    bracketed(printer, node, ['(', ')'], node.parameters),
    signatureTailDoc(printer, node),
  ],
  RestType: (printer, node) => [isPackInfer(node.type) ? '' : '...', printer.print(node.type)],
  AnyType: (printer, node) => anyDoc(printer, node),
  Fields: (printer, node) => {
    const entries = fieldList(printer, node, node.entries);
    const printedSite = siteOf(printer.tree, node, (part) => printedRelation(printer, part));
    return fieldsMarkOf(printer.tree, node) === 'structType' && printedSite === 'condition'
      ? ['struct ', entries]
      : entries;
  },
  FieldEntry: (printer, node) =>
    annotated(printer, node, [printer.print(node.field), ': ', printer.print(node.condition)]),
  Condition: (printer, node) => conditionDoc(printer, node),
  ConditionGroup: (printer, node) => parenthesized(printer.print(node.condition)),
  ConditionPart: (printer, node) => {
    const relation = printedRelation(printer, node);
    return relation === undefined
      ? printer.print(node.operand)
      : [relation, ' ', printer.print(node.operand)];
  },
  // A trait's `x: T` is the getter requirement it reads as (proposal 22, Rule 1), written so,
  // since the shorter form reads as a stored field, which a trait never asks.
  FieldDeclaration: (printer, node) =>
    annotated(printer, node, [
      `${functionWords({ isGetter: true })} `,
      printer.print(node.name),
      `(self: ${selfType}) -> `,
      printer.print(node.type),
    ]),
  ReferenceType: (printer, node) => ['&', printer.print(node.referent)],
  ParameterWords: (_printer, node) => parameterWordsText(node),
  // Braces follow `using` as they follow a struct's name, `Using{g: x}`; a name stands apart.
  UsingClause: (printer, node) => [
    node.shape.kind === 'Fields' ? 'using' : 'using ',
    printer.print(node.shape),
    node.alias === undefined ? '' : [' as ', node.alias.text],
  ],
  WordedType: (printer, node) => [printer.print(node.words), printer.print(node.item)],
  UnionType: (printer, node) => joined(printer, ' | ', node.members),
  MeetType: (printer, node) => joined(printer, ' & ', node.parts),
  DifferenceType: (printer, node) => [
    operandTighterThanDifference(printer, node.of),
    ' - ',
    operandTighterThanDifference(printer, node.minus),
  ],
  LiteralType: (printer, node) => printer.print(node.value),
  MemberType: (printer, node) => [printer.print(node.owner), '.', printer.print(node.name)],
  IndexedType: (printer, node) => [
    printer.print(node.owner),
    enclosed(printer, node, ['[', ']'], node.key),
  ],
  KeyofType: (printer, node) => ['keyof', enclosed(printer, node, ['(', ')'], node.owner)],
  TypeofType: (printer, node) => [
    'typeof',
    enclosedDoc(printer, node, ['(', ')'], qualified(printer, node.path)),
  ],
  InferType: (printer, node) => [
    node.parameter.isPack ? '...' : '',
    'infer ',
    printer.print(node.parameter),
  ],
  ConditionType: (printer, node) => printer.print(node.condition),
  TypeMatch: (printer, node) => [
    'match ',
    printer.print(node.subject),
    ':',
    indentedBody(printer, undefined, node.cases),
  ],
  TypeCase: (printer, node) =>
    group(['case ', printer.print(node.pattern), ':', indent([line, printer.print(node.type)])]),
  MappedField: (printer, node) =>
    annotated(printer, node, [
      enclosed(printer, node, ['[', ']'], node.parameter),
      ': ',
      printer.print(node.type),
    ]),
  OtherFields: () => '[_]',
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/** `types` printed apart by `separator`, as a union's members or a meet's parts. */
function joined(printer: Printer, separator: string, types: readonly TypeNode[]): builders.Doc {
  return join(
    separator,
    types.map((type) => printer.print(type)),
  );
}

/** `any(A & B)`, or a bare `any` printed as its grouping tells (the banner). */
function anyDoc(printer: Printer, node: AnyType): builders.Doc {
  const taken = takenOperandsOf(printer, node);
  if (taken === undefined) {
    return ['any ', joined(printer, ' & ', node.operands)];
  }
  const inside = joined(printer, ' & ', node.operands.slice(0, taken));
  const any = ['any', enclosedDoc(printer, node, ['(', ')'], inside)];
  const rest = node.operands.slice(taken).map((operand) => printer.print(operand));
  return rest.length === 0 ? any : join(' & ', [any, ...rest]);
}

/** How many of `node`'s names its `any` takes; undefined for a bare one whose grouping wasn't told. */
function takenOperandsOf(printer: Printer, node: AnyType): number | undefined {
  return takesEveryOperand(node) ? node.operands.length : printer.facts.anyGroupings.get(node);
}

/** Whether `node`'s `any` takes all its names whatever its grouping: called, or bare of one name. */
export function takesEveryOperand(node: AnyType): boolean {
  return node.form === 'call' || node.operands.length === 1;
}

/** `node`, in parentheses where it prints looser than `-` binds, as a bare `any` split by its grouping does. */
function operandTighterThanDifference(printer: Printer, node: TypeNode): builders.Doc {
  return bindsLooser(printedLevelOf(printer, node), 'difference')
    ? parenthesized(printer.print(node))
    : printer.print(node);
}

/** The level `node` binds at as printed: a bare `any` its grouping splits prints as a meet. */
function printedLevelOf(printer: Printer, node: TypeNode): TypeLevel {
  const splits =
    node.kind === 'AnyType' &&
    (takenOperandsOf(printer, node) ?? node.operands.length) < node.operands.length;
  return splits ? 'meet' : typeLevelOf(node);
}

/**
 * Whether `node` printed reads on into what follows it: a function type's result takes a whole
 * type, and a bare `any` printed as written takes every `&`-joined name after it.
 */
function readsOn(printer: Printer, node: TypeNode): boolean {
  return node.kind === 'FunctionType'
    ? node.returnType !== undefined
    : node.kind === 'AnyType' && takenOperandsOf(printer, node) === undefined;
}

/** The relation `part` prints with: its canonical one, where the facts tell it (the banner). */
export function printedRelation(
  printer: Printer,
  part: ConditionPartNode,
): ConditionRelation | undefined {
  return canonicalRelationOf(printer.facts.conditions?.relations, part);
}

/**
 * Each alternative of `node` joined by `or`, its terms by `and`; or, where the facts join it, the
 * bare form's `|` and `&` (the banner).
 */
function conditionDoc(printer: Printer, node: ConditionNode): builders.Doc {
  const bare = printer.facts.conditions?.joined.has(node) === true;
  return join(
    bare ? ' | ' : ' or ',
    node.alternatives.map((terms) => {
      // A lone term stands in the union; several, in a meet that binds tighter.
      const level = terms.length === 1 ? 'union' : 'meet';
      const printed = terms.map((term) =>
        bare ? termDoc(printer, term, level) : printer.print(term),
      );
      return join(bare ? ' & ' : ' and ', printed);
    }),
  );
}

/**
 * A part of a condition joined by `&` or `|`, in parentheses where its operand binds looser than the
 * join or reads on into the next.
 */
function termDoc(printer: Printer, term: ConditionTerm, level: 'meet' | 'union'): builders.Doc {
  // A group prints in its own parentheses.
  if (term.kind !== 'ConditionPart') {
    return printer.print(term);
  }
  const { operand } = term;
  return bindsLooser(printedLevelOf(printer, operand), level) || readsOn(printer, operand)
    ? parenthesized(printer.print(term))
    : printer.print(term);
}

/**
 * What follows a signature's parameters, as `parseSignatureTail` reads it: ` using S as c` and
 * ` -> R`, each where written.
 */
export function signatureTailDoc(printer: Printer, node: SignatureTail): builders.Doc {
  return [
    node.using === undefined ? '' : [' ', printer.print(node.using)],
    node.returnType === undefined ? '' : [' -> ', printer.print(node.returnType)],
  ];
}
