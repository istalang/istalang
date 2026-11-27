/**
 * Alias references reachable from a single declaration (§4.6). Its strongly connected component
 * is the set of these declarations with a path back to the root. A blocking edge inside it or a
 * return along only unguarded edges prevents closing the root.
 */

import { edgesReachedFrom } from '../../../../../foundation/structures/graphs/reachable.ts';
import {
  cyclicEdges,
  type GraphEdge,
} from '../../../../../foundation/structures/graphs/strongly-connected.ts';
import type { TypeAliasDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { NamedType } from '../../../../syntax/types/index.ts';

export interface AliasReference extends GraphEdge<TypeAliasDeclaration> {
  readonly node: NamedType;
  readonly guarded: boolean;
  readonly blocking: boolean;
}

/** A guarded component's internal references allow the caller to check regularity in written order. */
type AliasComponent =
  | { readonly kind: 'none' | 'cycle' }
  | { readonly kind: 'guarded'; readonly edges: readonly AliasReference[] };

/** The reference graph reached from `root`, restricted to the cyclic component to which it belongs. */
export function componentThrough(
  root: TypeAliasDeclaration,
  referencesOf: (alias: TypeAliasDeclaration) => readonly AliasReference[],
): AliasComponent {
  const edges = edgesReachedFrom([root], referencesOf, (edge) => edge.to);
  if (!edges.some(({ to }) => to === root)) {
    return { kind: 'none' };
  }
  const { cyclic, componentOf } = cyclicEdges(edges);
  const own = componentOf(root);
  const internal = cyclic.filter(({ from }) => componentOf(from) === own);
  const unguarded = internal.filter((edge) => !edge.guarded);
  if (
    internal.some((edge) => edge.blocking) ||
    (unguarded.some(({ to }) => to === root) &&
      cyclicEdges(unguarded).cyclic.some(({ from }) => from === root))
  ) {
    return { kind: 'cycle' };
  }
  return { kind: 'guarded', edges: internal };
}
