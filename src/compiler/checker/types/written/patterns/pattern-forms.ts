/**
 * What a type written right of `-` takes out of the left side (§4.2, Rule 6): the type a type
 * pattern written alike covers of a value of the left side (§11.3), so both read one form one way.
 * Literals, `None`, the types patterns name, a type parameter among them, `any(…)`, and tuples,
 * unions and optionals of these cover the type they write, where a test tells its values apart (the
 * algebra's `isTestable`). A name selecting members does so by the pattern's own rule
 * (named-selection.ts `namedSelection`): a generic type named bare covers the left side's instances
 * of it (`(Box<Int> | Int) - Box` is `Int`), none of an `any` type's values, whose own type it
 * can't name, nor a type parameter's, which an instantiation may make one; a type with its type
 * arguments, the member of the left side's union it names (`(Box<Int> | Box<String>) - Box<Int>`).
 * Where it covers none, it says why, as the pattern would be reported (`Covered`). A key-indexed or
 * member type, `keyof(…)`, a function or struct type, a name giving an associated type, or a trait
 * is no pattern's, whatever it reduces to.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import { type Handlers, handlerOf } from '../../../../../foundation/structures/kind-table.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { NamedType, TypeNode } from '../../../../syntax/types/index.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { isTestable, optionalOf, unionOf } from '../../algebra/index.ts';
import { laidOutElementsOf } from '../../algebra/layout.ts';
import { membersOf, type Type } from '../../type/index.ts';
import { neverType } from '../../type/primitives.ts';
import { unfolded } from '../../type/recursive-types.ts';
import { tupleType } from '../../type/tuples.ts';
import { namedPathOf } from '../names/named-paths.ts';
import type { Written } from '../written.ts';
import { namedSelection, selectionRefused } from './named-selection.ts';
import { kindMembers, patternName } from './pattern-types.ts';

/** Where a type right of `-` is written: the written place, and how a type written there reads. */
interface Covering extends Written {
  readonly resolve: (node: TypeNode) => Type;
}

/** What a type written right of `-` covers of the left side: a type, or why it covers none. */
export type Covered =
  | { readonly kind: 'covers'; readonly type: Type }
  | { readonly kind: 'refused'; readonly why: Diagnostic<AnchoredSpan> };

/** What a node covers of a value of the left side (`Covered`). */
type Cover = (covering: Covering, node: TypeNode, of: Type) => Covered;

const covered = (type: Type): Covered => ({ kind: 'covers', type });

/** No test tells the values `node` writes apart, as no type pattern writes them. */
const refused: Cover = (_, node) => ({
  kind: 'refused',
  why: checkerDiagnostics.untestedDifference(node.span),
});

/** The type `node` writes, where a test tells its values apart. */
const tested: Cover = (covering, node, of) => {
  const type = covering.resolve(node);
  return isTestable(type) ? covered(type) : refused(covering, node, of);
};

/** The type `build` makes of what each of `parts` covers, or the first reason one covers none. */
function coveredBy(parts: readonly Covered[], build: (types: readonly Type[]) => Type): Covered {
  const refusal = parts.find((part) => part.kind === 'refused');
  return (
    refusal ?? covered(build(parts.flatMap((part) => (part.kind === 'covers' ? [part.type] : []))))
  );
}

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
const covers: Handlers<Covering, TypeNode, [Type], Covered> = {
  NamedType: (covering, node, of) => namedCover(covering, node, of),
  LiteralType: tested,
  AnyType: tested,
  TypeofType: tested,
  OptionalType: (covering, node, of) =>
    coveredBy([patternCoverOf(covering, of, node.inner)], ([inner = neverType]) =>
      optionalOf(inner, covering.checker.typeRules),
    ),
  ParenthesizedType: (covering, node, of) => patternCoverOf(covering, of, node.inner),
  TupleType: (covering, node, of) =>
    coveredBy(
      node.elements.map((element, index) =>
        patternCoverOf(covering, elementsAt(covering, of, node.elements.length, index), element),
      ),
      tupleType,
    ),
  UnionType: (covering, node, of) =>
    coveredBy(
      node.members.map((member) => patternCoverOf(covering, of, member)),
      (members) => unionOf(members, covering.checker.typeRules),
    ),
  // Reported where it was read.
  Missing: tested,
  Invalid: tested,
  FunctionType: refused,
  Fields: refused,
  ReferenceType: refused,
  WordedType: refused,
  MeetType: refused,
  DifferenceType: refused,
  MemberType: refused,
  IndexedType: refused,
  KeyofType: refused,
  InferType: refused,
  ConditionType: refused,
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/** What the type `node` writes right of `-` covers of `of`, its left side (the banner). */
export function patternCoverOf(covering: Covering, of: Type, node: TypeNode): Covered {
  return handlerOf(covers, node)(covering, node, of);
}

/**
 * What a name covers of `of` (the banner): a generic type named bare, or a type with its type
 * arguments, the members of `of` a pattern naming it selects (`namedSelection`), refused as the
 * pattern is, and with type arguments where it selects none, since no test tells an instance's
 * values apart off a union's members; any other type a pattern names, that type. A name that
 * doesn't resolve was reported, and covers the error type.
 */
function namedCover(covering: Covering, node: NamedType, of: Type): Covered {
  const { checker } = covering;
  const { entity, members } = namedPathOf(checker.bindings, covering.module, node.path);
  if (entity === undefined) {
    return covered(covering.resolve(node));
  }
  const resolved = patternName(checker, entity);
  const named = resolved.type;
  const given =
    node.typeArguments.length === 0 ? undefined : node.typeArguments.map(covering.resolve);
  if (members.length > 0 || named.kind === 'none' || (named.kind !== 'generic' && !given)) {
    return named.kind === 'type' && members.length === 0
      ? tested(covering, node, of)
      : refused(covering, node, of);
  }
  const selection = namedSelection(checker, resolved, of).withArguments(given);
  if (selection === undefined) {
    return covered(covering.resolve(node));
  }
  if (selection.kind !== 'members') {
    const name = node.path.at(-1)?.text ?? '';
    const why = selectionRefused(selection, { span: node.span, name, given: given?.length ?? 0 });
    return { kind: 'refused', why };
  }
  return selection.members.length === 0 && given !== undefined
    ? refused(covering, node, of)
    : covered(unionOf(selection.members, checker.typeRules));
}

/**
 * The types the tuples of `count` elements among `of`'s members hold at `index` (`kindMembers`),
 * against which a tuple written right of `-` reads that element.
 */
function elementsAt(covering: Covering, of: Type, count: number, index: number): Type {
  const tuples = kindMembers(covering.checker, { kind: 'tuple', count }, membersOf(unfolded(of)));
  return unionOf(
    tuples.map(
      (tuple) => laidOutElementsOf(tuple, covering.checker.typeRules)?.[index] ?? neverType,
    ),
    covering.checker.typeRules,
  );
}
