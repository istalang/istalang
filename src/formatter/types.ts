/**
 * Types and conditions (spec §4.1, §5.1, §8.1; proposal 22). Braces print `struct` only where
 * their site doesn't already make them what they are (`bracesSiteOf`): never where a type stands,
 * since there `struct` before `{` changes nothing (§5.2) and the indented field block under a field
 * is sugar for the same type; where a condition stands, before a struct type; and after the old
 * `is`, before a struct constraint, bare when it has no entries (`struct` and `struct {}` are the
 * same). A condition prints its alternatives joined by `or`, its parts by `and`, but the old
 * `in U is A & B`, its `is` once before its first bound; an entry's condition follows its `:`, but
 * the old `name is C`. A
 * mapped entry prints its key as any type binder does, `[F in keyof(S)]: T` (§5.2). A type `match`'s cases stand on lines of their own, as a `match`
 * expression's do; a case's type follows its colon on the same line while it fits, indented below
 * otherwise (§4.6).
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
import {
  bracesSiteOf,
  type ConditionNode,
  type ConditionPartNode,
  type ConditionRelation,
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
    const site = bracesSiteOf(printer.tree, node);
    if (!node.isStruct || site === 'type') {
      return entries;
    }
    return site === 'legacy' && entries === '{}' ? 'struct' : ['struct ', entries];
  },
  FieldEntry: (printer, node) =>
    annotated(printer, node, [
      printer.print(node.field),
      node.condition.alternatives[0]?.[0]?.relation === 'is' ? ' ' : ': ',
      printer.print(node.condition),
    ]),
  Condition: (printer, node) => conditionDoc(printer, node),
  ConditionPart: (printer, node) =>
    node.relation === undefined
      ? printer.print(node.operand)
      : [relationWords[node.relation], ' ', printer.print(node.operand)],
  FieldDeclaration: (printer, node) =>
    annotated(printer, node, [printer.print(node.name), ': ', printer.print(node.type)]),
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
  const taken = takenTraitsOf(printer, node);
  if (taken === undefined) {
    return ['any ', joined(printer, ' & ', node.traits)];
  }
  const traits = joined(printer, ' & ', node.traits.slice(0, taken));
  const any = ['any', enclosedDoc(printer, node, ['(', ')'], traits)];
  const rest = node.traits.slice(taken).map((trait) => printer.print(trait));
  return rest.length === 0 ? any : join(' & ', [any, ...rest]);
}

/** How many of `node`'s names its `any` takes; undefined for a bare one whose grouping wasn't told. */
function takenTraitsOf(printer: Printer, node: AnyType): number | undefined {
  return node.form === 'call' || node.traits.length === 1
    ? node.traits.length
    : printer.facts.anyGroupings.get(node);
}

/** `node`, in parentheses where it prints as a meet, as a bare `any` split by its grouping does. */
function tighterThanMeet(printer: Printer, node: TypeNode): builders.Doc {
  const splits =
    node.kind === 'AnyType' &&
    (takenTraitsOf(printer, node) ?? node.traits.length) < node.traits.length;
  return splits ? parenthesized(printer.print(node)) : printer.print(node);
}

/** The word each relation is written with. */
const relationWords: Record<ConditionRelation, string> = {
  is: 'is',
  extends: 'extends',
  within: 'within',
  in: 'in',
  exactly: 'exactly',
};

/** Each alternative of `node`, joined by `or`. */
function conditionDoc(printer: Printer, node: ConditionNode): builders.Doc {
  return join(
    ' or ',
    node.alternatives.map((parts) => alternativeDoc(printer, parts)),
  );
}

/**
 * An alternative's parts: joined by `and`, but the old spelling's, `in U is A & B`, an `is` part
 * after another joined to it by `&` and after `in` by a space alone.
 */
function alternativeDoc(printer: Printer, parts: readonly ConditionPartNode[]): builders.Doc {
  return parts.map((part, index) => {
    const before = parts[index - 1];
    if (before === undefined) {
      return printer.print(part);
    }
    if (part.relation === 'is' && before.relation === 'is') {
      return [' ', printer.withComments(part, ['& ', printer.print(part.operand)])];
    }
    return [
      part.relation === 'is' && before.relation === 'in' ? ' ' : ' and ',
      printer.print(part),
    ];
  });
}
