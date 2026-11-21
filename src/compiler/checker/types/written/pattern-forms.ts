/**
 * What a type written right of `-` takes out of the left side (§4.2, Rule 6): the type a type
 * pattern written alike covers of a value of the left side (§11.3), so both read one form one way.
 * Literals, `None`, the types patterns name, `any(…)`, and tuples, unions and optionals of these
 * cover the type they write, where a test tells its values apart (the algebra's `isTestable`). A
 * name selecting members does so by the pattern's own rule (pattern-types.ts `namedSelection`): a
 * generic type named bare covers the left side's instances of it (`(Box<Int> | Int) - Box` is
 * `Int`), none of an `any` type's values, whose own type it can't name, nor a type parameter's,
 * which an instantiation may make one; a type with its type arguments, the member of the left side's
 * union it names (`(Box<Int> | Box<String>) - Box<Int>`). A key-indexed or member type,
 * `keyof(…)`, a function or struct type, a name giving an associated type, a trait or a type
 * parameter is no pattern's, whatever it reduces to.
 */

import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import type { Entity } from '../../../binder/entities.ts';
import type { NamedType, TypeNode } from '../../../syntax/types/index.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { isTestable, optionalOf, unionOf } from '../algebra/index.ts';
import { outerLayoutOf, unfolded } from '../type/computed-types.ts';
import { membersOf, type Type } from '../type/index.ts';
import { errorType, neverType, tupleElements, tupleType } from '../type/primitives.ts';
import { namedPathOf } from './named-paths.ts';
import { kindMembers, namedSelection, type PatternType, patternTypeOf } from './pattern-types.ts';
import { reportWritten, type Written } from './written.ts';

/** Where a type right of `-` is written: the written place, and how a type written there reads. */
interface Covering extends Written {
  readonly resolve: (node: TypeNode) => Type;
}

/** What a node covers of a value of the left side; undefined where no pattern writes it. */
type Cover = (covering: Covering, node: TypeNode, of: Type) => Type | undefined;

const refused = (): undefined => undefined;

/** The type `node` writes, where a test tells its values apart. */
const tested: Cover = (covering, node) => {
  const type = covering.resolve(node);
  return isTestable(type) ? type : undefined;
};

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
const covers: Handlers<Covering, TypeNode, [Type], Type | undefined> = {
  NamedType: (covering, node, of) => namedCover(covering, node, of),
  LiteralType: tested,
  AnyType: tested,
  OptionalType: (covering, node, of) => {
    const inner = patternCoverOf(covering, of, node.inner);
    return inner === undefined ? undefined : optionalOf(inner, covering.checker.typeRules);
  },
  ParenthesizedType: (covering, node, of) => patternCoverOf(covering, of, node.inner),
  TupleType: (covering, node, of) => {
    const elements = node.elements.map((element, index) =>
      patternCoverOf(covering, elementsAt(covering, of, node.elements.length, index), element),
    );
    return elements.every((element) => element !== undefined) ? tupleType(elements) : undefined;
  },
  UnionType: (covering, node, of) => {
    const members = node.members.map((member) => patternCoverOf(covering, of, member));
    return members.every((member) => member !== undefined)
      ? unionOf(members, covering.checker.typeRules)
      : undefined;
  },
  // Reported where it was read.
  Missing: tested,
  Invalid: tested,
  FunctionType: refused,
  StructType: refused,
  ReferenceType: refused,
  MeetType: refused,
  DifferenceType: refused,
  MemberType: refused,
  IndexedType: refused,
  KeyofType: refused,
  InferType: refused,
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/**
 * What the type `node` writes right of `-` covers of `of`, its left side (the banner); undefined
 * where no type pattern writes it, or a test can't tell its values apart.
 */
export function patternCoverOf(covering: Covering, of: Type, node: TypeNode): Type | undefined {
  return handlerOf(covers, node)(covering, node, of);
}

/**
 * What a name covers of `of` (the banner): a generic type named bare, or a type with its type
 * arguments, what a pattern naming it selects (`selectedCover`); any other type a pattern names,
 * that type. A name that doesn't resolve was reported, and covers the error type.
 */
function namedCover(covering: Covering, node: NamedType, of: Type): Type | undefined {
  const { entity, members } = namedPathOf(covering.checker.bindings, covering.module, node);
  if (entity === undefined) {
    return covering.resolve(node);
  }
  const named = patternTypeOf(covering.checker, entity);
  if (members.length > 0 || named.kind === 'none') {
    return undefined;
  }
  const given =
    node.typeArguments.length === 0 ? undefined : node.typeArguments.map(covering.resolve);
  if (named.kind === 'generic' || given !== undefined) {
    return selectedCover(covering, { node, entity, named, given }, unfolded(of));
  }
  return named.kind === 'type' ? tested(covering, node, of) : undefined;
}

/** A name right of `-` that selects members, as a pattern's does: what it names, and its type arguments. */
interface SelectingName {
  readonly node: NamedType;
  readonly entity: Entity;
  readonly named: PatternType;
  readonly given: readonly Type[] | undefined;
}

/**
 * The members of `left` a pattern naming `name` selects (`namedSelection`), on a union alone and
 * some member where it gives type arguments; against an `any` type alone, a bare generic name is an
 * error, and against a type parameter, which an instantiation may make one, no pattern's.
 */
function selectedCover(
  covering: Covering,
  { node, entity, named, given }: SelectingName,
  left: Type,
): Type | undefined {
  const { checker } = covering;
  const held = membersOf(left);
  if (held.some((member) => member.kind === 'parameter') || (given && left.kind !== 'union')) {
    return undefined;
  }
  if (left.kind === 'any' && given === undefined && named.kind === 'generic') {
    const name = named.declaration.name.text;
    reportWritten(covering, checkerDiagnostics.genericDowncast(node.span, name));
    return errorType;
  }
  const selection = namedSelection(checker, entity, given, held);
  const selected = selection?.kind === 'members' ? selection.members : [];
  return selected.length > 0 || (selection !== undefined && !given)
    ? unionOf(selected, checker.typeRules)
    : undefined;
}

/**
 * The types the tuples of `count` elements among `of`'s members hold at `index` (`kindMembers`),
 * against which a tuple written right of `-` reads that element.
 */
function elementsAt(covering: Covering, of: Type, count: number, index: number): Type {
  const tuples = kindMembers(covering.checker, { kind: 'tuple', count }, membersOf(unfolded(of)));
  return unionOf(
    tuples.map((tuple) => tupleElements(outerLayoutOf(tuple))?.[index] ?? neverType),
    covering.checker.typeRules,
  );
}
