/**
 * Recursive types merged by inclusion (proposal 21, Rule 4, design 2.3): inclusion needs a closed
 * graph, so a group closes first (../identity/recursive-types.ts), its graph's unions then merge
 * every member below another, its meets and differences reduce through their constructors
 * (index.ts) as no rebuilder before closing could, and the group closes again where any did.
 * Construction builds a recursive type through this, never by closing its group directly: a group
 * of aliases, and a recursive type whose parts substitution replaces (`mapRecursive`).
 */

import { sameItems } from '../../../../foundation/structures/equality.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { coreUnionOf, sameNormalForm } from '../identity/identity.ts';
import { closeRecursive, type RecursiveGroup, rebuiltFrom } from '../identity/recursive-types.ts';
import { mapAliasUse, type RecursiveLabel } from '../type/alias-uses.ts';
import type { RecursiveType } from '../type/computed-types.ts';
import type { DifferenceType, MeetType, ParameterKey, Type } from '../type/index.ts';
import {
  boundWithin,
  graphParts,
  graphPlaceOf,
  isLeafType,
  typeChildren,
  withChildrenAsWritten,
} from '../type/type-children.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { mergedByInclusion } from './inclusion.ts';
import { differenceOf, meetOfAll } from './index.ts';

/**
 * The types each body of `group` closes to (../identity/recursive-types.ts), its graph's unions
 * then merged by inclusion (Rule 4), which needs the graph closed, and closed again where any
 * merged: `type A = (Int, A) | (Int?, A) | None` is `(Int?, A) | None`.
 */
export function recursiveOf(group: RecursiveGroup): readonly Type[] {
  const closed = closeRecursive(group);
  const graph = closed.find((type) => type.kind === 'recursive')?.graph;
  // A group whose recursion closed away gives plain types, every union in them built by the core.
  const isBuilt = (type: Type, bound: ReadonlySet<ParameterKey>) =>
    graph === undefined ? !isLeafType(type) : graphPlaceOf(type, graph, bound) === 'built';
  const merged = (type: Type, bound: ReadonlySet<ParameterKey>): Type => {
    if (!isBuilt(type, bound)) {
      return type;
    }
    const children = typeChildren(type).map((child) => merged(child, bound));
    if (type.kind === 'meet' || type.kind === 'difference') {
      return reducedOnceClosed(type, children, group.rules);
    }
    if (type.kind !== 'union') {
      return children.every((child, index) => child === typeChildren(type)[index])
        ? type
        : withChildrenAsWritten(type, children);
    }
    const kept = mergedByInclusion(children, group.rules);
    return kept.length === type.members.length &&
      children.every((child, index) => child === type.members[index])
      ? type
      : coreUnionOf(kept);
  };
  if (graph === undefined) {
    return closed.map((type) => merged(type, new Set()));
  }
  const nodeOf = (type: Type) =>
    type.kind === 'recursive' && type.graph === graph ? type.node : undefined;
  // A body may close to a type holding the graph rather than to one of its nodes (`Int | A`), which
  // merges as the nodes do and closes again with them.
  const holding = closed.filter((type) => nodeOf(type) === undefined);
  const bodies = [...graph.nodes, ...holding].map((body) => merged(body, new Set()));
  if (
    bodies.every(
      (body, index) => body === (graph.nodes[index] ?? holding[index - graph.nodes.length]),
    )
  ) {
    return closed;
  }
  const reclosed = closeRecursive({
    bodies,
    placeholderOf: nodeOf,
    labels: [...graph.labels, ...holding.map(() => undefined)],
    rules: group.rules,
  });
  return closed.map(
    (type) => reclosed[nodeOf(type) ?? graph.nodes.length + holding.indexOf(type)] ?? type,
  );
}

/**
 * `type`, a meet or a difference holding the recursion, built again from `children` by its
 * constructor, which only a closed graph lets reduce; `type` itself where nothing reduced, so its
 * group needn't close again.
 */
function reducedOnceClosed(
  type: MeetType | DifferenceType,
  children: readonly Type[],
  rules: TypeRules,
): Type {
  const [of = type, minus = type] = children;
  const rebuilt =
    type.kind === 'meet' ? meetOfAll(children, rules) : differenceOf(of, minus, rules);
  return sameNormalForm(rebuilt, type) ? type : rebuilt;
}

/**
 * The recursive type `type` with each of its graph's parts and the types its labels name replaced
 * by what `map` gives, built again as the banner says; `type` itself when `map`
 * changes none. A label is how its node is written, never one of its parts, as an alias a type is
 * written through is (../type/index.ts), so a parameter only a label names, `T` of `Phantom<T> =
 * Int | Array<Phantom<T>>`, is replaced in the label alone.
 */
export function mapRecursive(
  type: RecursiveType,
  map: (part: Type) => Type,
  rules: TypeRules,
): Type {
  const { graph } = type;
  const mapped = new Map(graphParts(graph).map((part) => [part, map(part)] as const));
  const labels = graph.labels.map((label) => label && mapAliasUse(label, map));
  if (
    [...mapped].every(([part, replaced]) => part === replaced) &&
    sameItems<RecursiveLabel | undefined>()(labels, graph.labels)
  ) {
    return type;
  }
  const remapped = (each: Type, bound: ReadonlySet<ParameterKey>): Type => {
    switch (graphPlaceOf(each, graph, bound)) {
      case 'part':
        return mapped.get(each) ?? map(each);
      case 'built':
        return rebuiltWithin(each, bound);
      default:
        return each;
    }
  };
  const rebuiltWithin = (each: Type, bound: ReadonlySet<ParameterKey>): Type => {
    const inner = boundWithin(each, bound);
    return rebuiltFrom(
      each,
      typeChildren(each).map((child) => remapped(child, inner)),
    );
  };
  const bodies = graph.nodes.map((body) => rebuiltWithin(body, new Set()));
  const closed = recursiveOf({
    bodies,
    placeholderOf: (each) =>
      each.kind === 'recursive' && each.graph === graph ? each.node : undefined,
    labels,
    rules,
  });
  const result = closed[type.node] ?? unreachable('A node closed to nothing.');
  return type.alias === undefined ? result : { ...result, alias: type.alias };
}
