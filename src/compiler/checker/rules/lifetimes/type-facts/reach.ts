/**
 * Which heap nodes a value of a type holds directly (`top`) and may reach through them (`inner`), at
 * one of the analysis's two grains (design.md §5.1, §5.5; proposal 25B, rule 5):
 *
 * - **`handles`**, the grain cycles are reported at: a node is a handle's cell or a closure, and
 *   everything else a value holds is transparent. Type arguments are not told apart (`Slot<A>` and
 *   `Slot<B>` are one `Slot`), so the graph only ever says more than the types do. Whether a part
 *   reaches a disposable at all, relevance, prunes it: a part reaching none holds no handle that
 *   matters, an inert function no closure, and one that may reach one may hold any handle.
 * - **`nodes`**, the grain copies are stated at: an `@UnboundedSize` value's node is a node too, its
 *   items behind it as a handle's state is behind the handle, and nothing is pruned by relevance,
 *   since every node a write may copy matters. Unbounded nodes are told apart by their whole type,
 *   so an `Array<Order>` and the `Array<Line>` an order holds are never one node; one whose type
 *   isn't known yet (`Array<T>`) may be any node of its declaration.
 *
 * What a plain function, a type parameter or an `any` value holds is any node at all. The fold walks
 * what a value holds once (types/properties/value-walk.ts).
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { typeKeys } from '../../../types/identity/type-keys/index.ts';
import { anyTypesIn, computedTypesIn, openKeysIn } from '../../../types/parts/type-parts.ts';
import { isHandleType } from '../../../types/properties/handles.ts';
import { foldValue, heldView, type ValueFold } from '../../../types/properties/value-walk.ts';
import { ownRelevance } from '../../../types/traits/derived/sendability.ts';
import { isOpaque } from '../../../types/type/computed-types.ts';
import type { NominalEntity, NominalType, Type } from '../../../types/type/index.ts';

/** What the analysis counts as a node: handles alone, or unbounded values' nodes too (the banner). */
export type Grain = 'handles' | 'nodes';

/**
 * Whether `grain`'s nodes are values, an unbounded one a node of its own, rather than the handles
 * values reach: what every reading of a node that differs by grain asks. Where they are, a
 * collection's items are behind it and a clone is a value of its own sharing its argument's nodes,
 * and parameter words speak of them (proposal 25B, rule 4): code nobody sees keeps only what words
 * let it, and a closure's captures go where it goes. Where nodes are handles, a word promises a
 * value isn't kept, never that its handles aren't, which a kept copy shares: such code may keep
 * anything it is given, and every capture leaks.
 */
export function nodesAreValues(grain: Grain): boolean {
  return grain === 'nodes';
}

/**
 * A node's kind: a handle's declaration, or an unbounded node's key, `<declaration>|<type>`, its
 * type `*` where not known yet.
 */
type NodeKind = NominalEntity | string;

/** Nodes by kind, or any node at all. */
type Handles = 'any' | ReadonlySet<NodeKind>;

/**
 * The nodes a value of a type holds directly (`top`), and those it may reach through them
 * (`inner`); and whether it may hold a closure directly, or reach one. A closure is an object of
 * its own, which only another closure may be; what a plain one captures is no part of its type, so
 * it may reach any node at all.
 */
export interface HandleReach {
  readonly top: Handles;
  readonly inner: Handles;
  readonly topClosures: boolean;
  readonly innerClosures: boolean;
}

/** What a value of any type at all may hold and reach: anything. */
export const anyReach: HandleReach = {
  top: 'any',
  inner: 'any',
  topClosures: true,
  innerClosures: true,
};

/**
 * What a type not known yet (a type parameter's, or one computed from it) holds: anything, as some
 * instantiation may make it; or nothing, as what a value holds whatever its instantiation is. An
 * `any` value's own type is known to no instantiation either, so at the `nodes` grain it may hold
 * anything in both readings: a function giving back an `any(Named)` may give back a closure.
 */
type Unknown = 'anything' | 'nothing';

/** How a reach is folded: at which grain, and what a type not known yet holds. */
interface ReachOptions {
  readonly grain: Grain;
  readonly unknown?: Unknown;
  /** Whether values of `type` are unbounded nodes (`@UnboundedSize`), read at the `nodes` grain. */
  readonly isUnbounded: (type: NominalType) => boolean;
}

/** The nodes values of `type` hold and may reach, at `options`' grain. */
export function reachOf(checker: CheckerContext, type: Type, options: ReachOptions): HandleReach {
  const { top, inner } = foldValue(heldView(checker), type, reachFold(checker, options));
  if (top.any) {
    return anyReach;
  }
  if (top.closures || inner.any || inner.closures) {
    return {
      top: top.handles,
      inner: 'any',
      topClosures: top.closures,
      innerClosures: true,
    };
  }
  return {
    top: top.handles,
    inner: inner.handles,
    topClosures: false,
    innerClosures: false,
  };
}

/** Whether a value of a reach holds or may reach any node at all. */
export function reachesAnything(reach: HandleReach): boolean {
  return reach.topClosures || reach.innerClosures || !isEmpty(reach.top) || !isEmpty(reach.inner);
}

function isEmpty(handles: Handles): boolean {
  return handles !== 'any' && handles.size === 0;
}

/** Whether a value reaching `holder`'s inner nodes may reach what `value` holds at its top. */
export function mayReach(holder: HandleReach, value: HandleReach): boolean {
  return meet(holder.inner, value.top) || (holder.innerClosures && value.topClosures);
}

/** Whether two values may hold one node, or one closure, directly. */
export function mayHoldOne(first: HandleReach, second: HandleReach): boolean {
  return meet(first.top, second.top) || (first.topClosures && second.topClosures);
}

/** Whether two values may reach one node or closure, at any depth. */
export function mayReachOne(first: HandleReach, second: HandleReach): boolean {
  const firstAll = {
    handles: union(first.top, first.inner),
    closures: first.topClosures || first.innerClosures,
  };
  const secondAll = {
    handles: union(second.top, second.inner),
    closures: second.topClosures || second.innerClosures,
  };
  return meet(firstAll.handles, secondAll.handles) || (firstAll.closures && secondAll.closures);
}

function union(first: Handles, second: Handles): Handles {
  return first === 'any' || second === 'any' ? 'any' : kindsOf(first, second);
}

/**
 * The kinds of `first` and of `second`, each once: either set itself where the other is empty or
 * the same.
 */
function kindsOf(
  first: ReadonlySet<NodeKind>,
  second: ReadonlySet<NodeKind>,
): ReadonlySet<NodeKind> {
  if (second.size === 0 || first === second) {
    return first;
  }
  return first.size === 0 ? second : new Set([...first, ...second]);
}

/** Whether two node sets may share a node. */
function meet(first: Handles, second: Handles): boolean {
  if (first === 'any') {
    return second === 'any' || second.size > 0;
  }
  if (second === 'any') {
    return first.size > 0;
  }
  for (const each of first) {
    if (second.has(each) || (typeof each === 'string' && meetsTyped(each, second))) {
      return true;
    }
  }
  return false;
}

/** Whether the unbounded node `kind` may be one of `others`: one of its declaration not known yet. */
function meetsTyped(kind: string, others: ReadonlySet<NodeKind>): boolean {
  const [declaration, type] = kind.split('|') as [string, string];
  if (type !== unknownType) {
    return others.has(`${declaration}|${unknownType}`);
  }
  for (const other of others) {
    if (typeof other === 'string' && other.startsWith(`${declaration}|`)) {
      return true;
    }
  }
  return false;
}

/** Whether two reaches say alike, for an entry's cutoff. */
export function sameHandleReach(first: HandleReach, second: HandleReach): boolean {
  return (
    sameHandles(first.top, second.top) &&
    sameHandles(first.inner, second.inner) &&
    first.topClosures === second.topClosures &&
    first.innerClosures === second.innerClosures
  );
}

function sameHandles(first: Handles, second: Handles): boolean {
  if (first === 'any' || second === 'any') {
    return first === second;
  }
  return first.size === second.size && [...first].every((each) => second.has(each));
}

/**
 * What a value holds at one level: any node at all, a part not known yet making it so; else nodes
 * by kind, and whether a closure.
 */
interface Held {
  readonly any: boolean;
  readonly handles: ReadonlySet<NodeKind>;
  readonly closures: boolean;
}

/** What a value holds at its top, and through its nodes, at any depth. */
interface Reached {
  readonly top: Held;
  readonly inner: Held;
}

/** What a level holding nothing says. */
const holdsNone: Held = { any: false, handles: new Set(), closures: false };

/** What a part holding no node, no closure and no type not known yet holds. */
const reachesNone: Reached = { top: holdsNone, inner: holdsNone };

/** The type a node's key spells where its type isn't known yet. */
const unknownType = '*';

/** What a value that is the node `kind` holds at its top: that node. */
function nodeReached(kind: NodeKind): Reached {
  return { ...reachesNone, top: { ...holdsNone, handles: new Set([kind]) } };
}

/** Two levels' holdings together. */
function bothHeld(first: Held, second: Held): Held {
  return {
    any: first.any || second.any,
    handles: kindsOf(first.handles, second.handles),
    closures: first.closures || second.closures,
  };
}

/**
 * The fold of what a value holds into the nodes it reaches (the banner): a node at its top, whose
 * cells or items hold its inner reach; a closure, for a function; any at all for a type parameter
 * or an `any` value, or, with `unknown` nothing, nothing for a type known only per instantiation. A
 * recursive value type holds nothing more where it recurs.
 */
function reachFold(checker: CheckerContext, options: ReachOptions): ValueFold<Reached> {
  const { grain, unknown = 'anything' } = options;
  const nodeOf = (part: Type) => nodeKindOf(part, options);
  const ownOf = nodesAreValues(grain) ? copiedOwn(unknown) : relevantOwn(checker, unknown);
  return {
    // A node reached again through cells is reached still, a parent pointer, its cells walked once.
    again: (part) => {
      const node = nodeOf(part);
      return node === undefined ? reachesNone : nodeReached(node);
    },
    own: (part) => {
      const node = nodeOf(part);
      return node === undefined ? ownOf(part) : nodeReached(node);
    },
    join: (first, second) => ({
      top: bothHeld(first.top, second.top),
      inner: bothHeld(first.inner, second.inner),
    }),
    // A function holds nothing; at the `handles` grain a part saying anything of reaching a
    // disposable itself says all its type does. A node's cells or items are walked, as its inner
    // reach.
    enters: (part) =>
      nodeOf(part) !== undefined ||
      (part.kind !== 'function' && (nodesAreValues(grain) || ownRelevance(checker, part) === 'no')),
    through: (part, held) =>
      nodeOf(part) === undefined ? held : { top: holdsNone, inner: bothHeld(held.top, held.inner) },
    settled: ({ top }) => top.any,
  };
}

/** The node a value of `type` is itself at `options`' grain: a handle's, or an unbounded value's. */
function nodeKindOf(type: Type, { grain, isUnbounded }: ReachOptions): NodeKind | undefined {
  if (type.kind !== 'nominal') {
    return undefined;
  }
  if (isHandleType(type)) {
    return type.entity;
  }
  return nodesAreValues(grain) && isUnbounded(type) ? unboundedKind(type) : undefined;
}

/**
 * Whether a value of `type` is only its parts at `options`' grain: a struct, tuple or anonymous
 * struct that is no node itself, so what holds it directly holds its parts' nodes and no other.
 * A union, a function or a type not known yet may be a node itself, so none is.
 */
export function isOnlyItsParts(type: Type, options: ReachOptions): boolean {
  switch (type.kind) {
    case 'nominal':
      return nodeKindOf(type, options) === undefined;
    case 'tuple':
    case 'anonymous':
      return true;
    default:
      return false;
  }
}

/** What a part holds itself at the `handles` grain: as relevant as it is (the banner). */
function relevantOwn(checker: CheckerContext, unknown: Unknown): (part: Type) => Reached {
  return (part) => {
    const own = ownRelevance(checker, part);
    const top =
      part.kind === 'function'
        ? { ...holdsNone, closures: own !== 'no' }
        : { ...holdsNone, any: own === 'yes' || (own === 'depends' && unknown === 'anything') };
    return { ...reachesNone, top };
  };
}

/** What a part holds itself at the `nodes` grain: a closure, or anything where not known yet. */
function copiedOwn(unknown: Unknown): (part: Type) => Reached {
  return (part) => {
    if (part.kind === 'function') {
      return { ...reachesNone, top: { ...holdsNone, closures: true } };
    }
    return part.kind === 'any' || (isUnknown(part) && unknown === 'anything')
      ? { ...reachesNone, top: { ...holdsNone, any: true } }
      : reachesNone;
  };
}

/** The kind of the unbounded node `type` is: its declaration's, and its whole type where known. */
function unboundedKind(type: NominalType): string {
  const declaration = typeKeys.identityOf(type.entity);
  const known = !type.arguments.some(mentionsUnknown);
  return `${declaration}|${known ? typeKeys.typeKey(type) : unknownType}`;
}

/** Whether `type` names a type known only per instantiation, or an `any`, anywhere in it. */
function mentionsUnknown(type: Type): boolean {
  return (
    openKeysIn(type).length > 0 || anyTypesIn(type).length > 0 || computedTypesIn(type).length > 0
  );
}

/** Whether `type` is known only per instantiation, or any value at all. */
export function isUnknown(type: Type): boolean {
  return isOpaque(type) || type.kind === 'any';
}
