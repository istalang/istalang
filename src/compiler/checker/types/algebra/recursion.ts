/**
 * Recursive types merged by inclusion (proposal 21, Rule 4, design 2.3): inclusion needs a closed
 * graph, so a group closes first (../identity/recursive-types.ts), its graph's unions then merge
 * every member below another, and the group closes again where any did. Construction builds a
 * recursive type through this, never by closing its group directly.
 */

import { closeRecursive, type RecursiveGroup } from '../identity/recursive-types.ts';
import type { Type } from '../type/index.ts';
import { graphPlaceOf, typeChildren, withChildrenAsWritten } from '../type/type-children.ts';
import { mergedByInclusion } from './inclusion.ts';

/**
 * The types each body of `group` closes to (../identity/recursive-types.ts), its graph's unions then
 * merged by inclusion (Rule 4), which needs the graph closed, and closed again where any merged:
 * `type A = (Int, A) | (Int?, A) | None` is `(Int?, A) | None`.
 */
export function recursiveOf(group: RecursiveGroup): readonly Type[] {
  const closed = closeRecursive(group);
  const graph = closed.find((type) => type.kind === 'recursive')?.graph;
  if (graph === undefined) {
    return closed;
  }
  const merged = (type: Type, bound: Parameters<typeof graphPlaceOf>[2]): Type => {
    if (graphPlaceOf(type, graph, bound) !== 'built') {
      return type;
    }
    const children = typeChildren(type).map((child) => merged(child, bound));
    if (type.kind !== 'union') {
      return children.every((child, index) => child === typeChildren(type)[index])
        ? type
        : withChildrenAsWritten(type, children);
    }
    const kept = mergedByInclusion(children, group.rules);
    return kept.length === type.members.length &&
      children.every((child, index) => child === type.members[index])
      ? type
      : { kind: 'union', members: kept };
  };
  const bodies = graph.nodes.map((body) => merged(body, new Set()));
  if (bodies.every((body, index) => body === graph.nodes[index])) {
    return closed;
  }
  const nodeOf = (type: Type) =>
    type.kind === 'recursive' && type.graph === graph ? type.node : undefined;
  const reclosed = closeRecursive({
    bodies,
    placeholderOf: nodeOf,
    labels: graph.labels,
    rules: group.rules,
  });
  return closed.map((type) => reclosed[nodeOf(type) ?? -1] ?? type);
}
