/**
 * The edges of the expansion graph over functions (functions.ts): what a caller's use of a callee,
 * and a witness meeting a requirement, each add; an edge as reported; and which cycles only the
 * functions judged close, though another's call grows them.
 */

import { sameItems, sameProperties } from '../../../../../foundation/structures/equality.ts';
import { type TypeBinder, typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { RunCode } from '../../../surface/calls/expansion-run.ts';
import type { ResolvedCall } from '../../../surface/calls/resolved-call.ts';
import { metRequirements } from '../../../types/traits/met-requirements.ts';
import type { ParameterKey, Type } from '../../../types/type/index.ts';
import { type ArgumentEdge, argumentEdges, growingAmong } from './edges.ts';

/** An edge of the graph, leading from `caller` to `callee`, wherever the call making it stands. */
export interface Edge extends ArgumentEdge {
  readonly caller: FunctionDeclaration;
  readonly callee: FunctionDeclaration;
  /**
   * The declaration whose code holds the call: `caller` itself, or, for an edge from a requirement
   * to its witness, the function or constant whose call or conversion into an `any` chooses the
   * witness.
   */
  readonly maker: RunCode;
}

/** An edge, at the call that makes it. */
export interface SitedEdge extends Edge {
  readonly site: NodeOf<string>;
}

/** An edge reported, and where its maker only closes the cycle, the edge another's call grows it by. */
export interface Reported {
  readonly edge: Edge;
  readonly grownBy: Edge | undefined;
}

export const sameEdges = sameItems<Edge>(sameProperties);

export const sameReported = sameItems<Reported>(
  (first, second) =>
    sameProperties(first.edge, second.edge) &&
    (first.grownBy === second.grownBy ||
      (first.grownBy !== undefined &&
        second.grownBy !== undefined &&
        sameProperties(first.grownBy, second.grownBy))),
);

/**
 * The components of `growing` that grow only through an edge `judged` make, though none of them
 * makes an expanding edge there, each with an expanding edge of its own: one made outside `judged`,
 * on no cycle of the edges made outside it alone. Whoever judges those edges alone sees no cycle,
 * and `judged` has no expanding call of its own to report it at, so its calls on the cycle are
 * where it is reported.
 */
export function closedBy(
  judged: ReadonlySet<RunCode>,
  reached: readonly Edge[],
  growing: readonly Edge[],
  componentOf: (node: TypeBinder) => TypeBinder | undefined,
): ReadonlyMap<TypeBinder | undefined, Edge> {
  const expanding = growing.filter((edge) => edge.expanding);
  const outside = expanding.filter(({ maker }) => !judged.has(maker));
  if (outside.length === 0) {
    return new Map();
  }
  const grownInside = new Set(
    expanding.filter(({ maker }) => judged.has(maker)).map(({ from }) => componentOf(from)),
  );
  const apart = new Set(growingAmong(reached.filter(({ maker }) => !judged.has(maker))).growing);
  const closed = new Map<TypeBinder | undefined, Edge>();
  for (const edge of outside) {
    const component = componentOf(edge.from);
    if (!(apart.has(edge) || grownInside.has(component) || closed.has(component))) {
      closed.set(component, edge);
    }
  }
  return closed;
}

/** The edges `caller` makes using `callee` with `typeArguments`, from its own type parameters. */
export function usedBy(
  caller: FunctionDeclaration,
  callee: FunctionDeclaration,
  typeArguments: readonly Type[],
): readonly Omit<Edge, 'maker'>[] {
  const own = new Set<ParameterKey>(typeParametersOf(caller.typeParameters));
  return argumentEdges(own, callee.typeParameters, typeArguments).map((edge) => ({
    ...edge,
    caller,
    callee,
  }));
}

/**
 * The edges conformance adds where `call` chooses the witnesses of its callee's constraints: from
 * each generic function a constraint's trait requires to the witness meeting it, whose type
 * arguments are built from the requirement's own (§8.2). A requirement call names the
 * requirement, so a cycle through a witness runs through the requirement it meets.
 */
export function metEdges(
  checker: CheckerContext,
  call: ResolvedCall,
): readonly Omit<Edge, 'maker'>[] {
  return metRequirements(checker, call.witnesses).flatMap(({ required, witness }) =>
    usedBy(required, witness.function, witness.typeArguments),
  );
}
