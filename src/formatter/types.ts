/**
 * Types and conditions (spec §4.1, §5.1, §8.1; proposal 22). Braces print `struct` only where
 * their site doesn't already make them what they are (`bracesSiteOf`): never where a type stands,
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
import { modifiersText } from '../compiler/syntax/tokens/words/modifiers.ts';
import type { AnyType } from '../compiler/syntax/types/any-types.ts';
import { canonicalRelationOf } from '../compiler/syntax/types/canonical-conditions.ts';
import {
  bracesSiteOf,
  type ConditionNode,
  type ConditionPartNode,
  type ConditionRelation,
  type ConditionTerm,
  fieldsKindOf,
} from '../compiler/syntax/types/conditions.ts';
import type { TypeNode, TypePart } from '../compiler/syntax/types/index.ts';
import { annotated, indentedBody } from './layout/bodies.ts';
import {
  angled,
  bracketed,
  enclosed,
  enclosedDoc,
  fieldList,
  parenthesized,
  tupleList,
} from './layout/lists.ts';
import type { Printer, Printers } from './printer.ts';

const { group, indent, join, line } = builders;

type TypeKind = Exclude<TypeNode | TypePart, { kind: 'Missing' | 'Invalid' }>;

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
export const typePrinters: Printers<TypeKind> = {
  NamedType: (printer, node) => [
    join(
      '.',
      node.path.map((name) => printer.print(name)),
    ),
    angled(printer, node.typeArguments),
  ],
  OptionalType: (printer, node) => [tighterThanMeet(printer, node.inner), '?'],
  TupleType: (printer, node) => tupleList(printer, node, node.elements),
  ParenthesizedType: (printer, node) => enclosed(printer, node, ['(', ')'], node.inner),
  FunctionType: (printer, node) => [
    modifiersText(node.qualifiers),
    'fn',
    bracketed(printer, node, ['(', ')'], node.parameters),
    node.returnType === undefined ? '' : [' -> ', printer.print(node.returnType)],
  ],
  RestType: (printer, node) => ['...', printer.print(node.type)],
  AnyType: (printer, node) => anyDoc(printer, node),
  Fields: (printer, node) => {
    const entries = fieldList(printer, node, node.entries);
    const printedSite = bracesSiteOf(printer.tree, node, (part) => printedRelation(printer, part));
    return fieldsKindOf(printer.tree, node) === 'structType' && printedSite === 'condition'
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
      : [relationWords[relation], ' ', printer.print(node.operand)];
  },
  // A trait's `x: T` is the getter requirement it reads as (proposal 22, Rule 1), written so,
  // since the shorter form reads as a stored field, which a trait never asks.
  FieldDeclaration: (printer, node) =>
    annotated(printer, node, [
      'fn get ',
      printer.print(node.name),
      '(self: Self) -> ',
      printer.print(node.type),
    ]),
  ReferenceType: (printer, node) => ['&', printer.print(node.referent)],
  UnionType: (printer, node) => joined(printer, ' | ', node.members),
  MeetType: (printer, node) => joined(printer, ' & ', node.parts),
  DifferenceType: (printer, node) => [
    tighterThanMeet(printer, node.of),
    ' - ',
    tighterThanMeet(printer, node.minus),
  ],
  LiteralType: (printer, node) => printer.print(node.value),
  MemberType: (printer, node) => [printer.print(node.owner), '.', printer.print(node.name)],
  IndexedType: (printer, node) => [
    printer.print(node.owner),
    enclosed(printer, node, ['[', ']'], node.key),
  ],
  KeyofType: (printer, node) => ['keyof', enclosed(printer, node, ['(', ')'], node.owner)],
  InferType: (printer, node) => ['infer ', printer.print(node.parameter)],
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
  return node.form === 'call' || node.operands.length === 1
    ? node.operands.length
    : printer.facts.anyGroupings.get(node);
}

/** `node`, in parentheses where it prints as a meet, as a bare `any` split by its grouping does. */
function tighterThanMeet(printer: Printer, node: TypeNode): builders.Doc {
  const splits =
    node.kind === 'AnyType' &&
    (takenOperandsOf(printer, node) ?? node.operands.length) < node.operands.length;
  return splits ? parenthesized(printer.print(node)) : printer.print(node);
}

/** The word each relation is written with. */
const relationWords: Record<ConditionRelation, string> = {
  extends: 'extends',
  within: 'within',
  in: 'in',
  exactly: 'exactly',
};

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
      const [only, ...others] = terms;
      if (!bare) {
        return join(
          ' and ',
          terms.map((term) => printer.print(term)),
        );
      }
      return only !== undefined && others.length === 0
        ? termDoc(printer, only, 'union')
        : join(
            ' & ',
            terms.map((term) => termDoc(printer, term, 'meet')),
          );
    }),
  );
}

/**
 * A bare term joined by `&` or `|`, in parentheses where its operand binds looser than the join:
 * a union under `&`, a function type's result, a bare `any` whose names would take the next.
 */
function termDoc(printer: Printer, term: ConditionTerm, level: 'meet' | 'union'): builders.Doc {
  if (term.kind !== 'ConditionPart') {
    return printer.print(term);
  }
  const { operand } = term;
  const looser =
    (operand.kind === 'FunctionType' && operand.returnType !== undefined) ||
    (level === 'meet' &&
      (operand.kind === 'UnionType' ||
        (operand.kind === 'AnyType' && takenOperandsOf(printer, operand) === undefined)));
  return looser ? parenthesized(printer.print(term)) : printer.print(term);
}
