/**
 * Traversal derived from the node vocabulary (index.ts).
 *
 * Children are found by reading a node's fields, not from a per-kind list. A field holds a node, an
 * array of nodes, an optional node or node array, a record of words, or a primitive (node.ts), so
 * any object with a `kind` and a `span` is a child. Adding a node kind therefore needs no traversal
 * change. Children come back in source order, derived from their spans, so no builder has to put
 * fields in any order. Spans compare only within a segment (positions.ts), so children heading
 * segments of their own, a module's items and a trait's members, come after the rest, in the order
 * their field lists them.
 *
 * A function's body is the one child not in a field: the tree holds it, so a declaration's node can
 * outlive an edit of its body (docs/work/done/m6-m7/incremental-checking.md). Traversal therefore
 * takes the tree, and a function's children are its fields' and then its body. A walk that reaches
 * bodies its own way, as checking does through the reads it records, takes a node's field children
 * alone.
 *
 * What tools ask of a tree by position derives from the same children, memoized on the immutable
 * node or tree: a node's parent, the text a node and everything under it cover (its extent, as its
 * own span is anchored to its segment: positions.ts), and the nodes at an offset. A child's
 * extent lies inside its parent's and before its next sibling's (the parser's tests hold every tree
 * to it), so the nodes at an offset are found by descending from the root.
 */

import { memo, SequenceMemo, weakly } from '../../../foundation/structures/memo/index.ts';
import type { Span } from '../../../foundation/text/span.ts';
import type { FunctionDeclaration } from '../declarations/functions.ts';
import type { Lambda } from '../expressions/closures/lambdas.ts';
import {
  bodyOf,
  isNode,
  type SyntaxNode,
  type SyntaxTree,
  type TreeBodies,
  type TreePlaces,
} from './index.ts';
import { spanIn } from './positions.ts';

const fieldChildren = new WeakMap<SyntaxNode, readonly SyntaxNode[]>();

/** A node's direct children in `tree`, in source order. */
export function childrenOf(tree: TreeBodies, node: SyntaxNode): readonly SyntaxNode[] {
  const inFields = fieldChildrenOf(node);
  const body = node.kind === 'FunctionDeclaration' ? bodyOf(tree, node) : undefined;
  return body === undefined ? inFields : [...inFields, body];
}

/**
 * The children `node`'s fields hold, in source order: all of them, but for a function's body.
 * An immutable node holds them for good; a leaf, as most nodes are, is read again instead of kept,
 * which costs less than its entry does each garbage collection.
 */
export function fieldChildrenOf(node: SyntaxNode): readonly SyntaxNode[] {
  const known = fieldChildren.get(node);
  if (known !== undefined) {
    return known;
  }
  const children = orderedFieldChildren(node);
  if (children.length > 0) {
    fieldChildren.set(node, children);
  }
  return children;
}

function orderedFieldChildren(node: SyntaxNode): readonly SyntaxNode[] {
  const inSegment: SyntaxNode[] = [];
  const headingOthers: SyntaxNode[] = [];
  let isSorted = true;
  visitFieldChildren(node, (child) => {
    if (child.span.segment !== node.span.segment) {
      headingOthers.push(child);
      return;
    }
    isSorted &&= (inSegment.at(-1)?.span.from ?? 0) <= child.span.from;
    inSegment.push(child);
  });
  if (!isSorted) {
    inSegment.sort((first, second) => first.span.from - second.span.from);
  }
  return headingOthers.length === 0 ? inSegment : inSegment.concat(headingOthers);
}

/** Visits the children `fieldChildrenOf` gives, in the order of the fields holding them. */
export function visitFieldChildren(node: SyntaxNode, visit: (child: SyntaxNode) => void): void {
  for (const value of Object.values(node)) {
    visitNodesIn(value, visit);
  }
}

/** Visits the nodes a field holds: one, a list of them, or a list of lists (a condition's alternatives). */
function visitNodesIn(value: unknown, visit: (child: SyntaxNode) => void): void {
  if (Array.isArray(value)) {
    for (const each of value) {
      visitNodesIn(each, visit);
    }
  } else if (isNode(value)) {
    visit(value);
  }
}

const parents = new WeakMap<SyntaxTree, ReadonlyMap<SyntaxNode, SyntaxNode>>();

/** The node `node` is a child of in `tree`; undefined for the root, or a node `tree` lacks. */
export function parentOf(tree: SyntaxTree, node: SyntaxNode): SyntaxNode | undefined {
  return memo(parents, tree, () => parentsIn(tree)).get(node);
}

/** `node` and the nodes holding it, innermost first, up to its module's root. */
export function ancestorsOf(tree: SyntaxTree, node: SyntaxNode): readonly SyntaxNode[] {
  const path = [node];
  for (let parent = parentOf(tree, node); parent !== undefined; parent = parentOf(tree, parent)) {
    path.push(parent);
  }
  return path;
}

function parentsIn(tree: SyntaxTree): ReadonlyMap<SyntaxNode, SyntaxNode> {
  const parentOfNode = new Map<SyntaxNode, SyntaxNode>();
  for (const parent of nodesUnder(tree, tree.root)) {
    for (const child of childrenOf(tree, parent)) {
      parentOfNode.set(child, parent);
    }
  }
  return parentOfNode;
}

/**
 * `node` and every node under it in `tree`, in source order, each before its children. Trees nest
 * as deep as the parser allows, so the walk keeps its own stack.
 */
export function nodesUnder(tree: TreeBodies, node: SyntaxNode): readonly SyntaxNode[] {
  const nodes: SyntaxNode[] = [];
  const pending = [node];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    nodes.push(next);
    const children = childrenOf(tree, next);
    for (let index = children.length - 1; index >= 0; index -= 1) {
      pending.push(children[index] as SyntaxNode);
    }
  }
  return nodes;
}

/**
 * The nodes of `tree` holding `offset`, from the root to the innermost. A node holds the offsets
 * its extent covers, from its start up to its end, not including it: of two nodes that touch, only
 * the second holds the offset where they meet, and an empty node, such as a `Missing`, holds none.
 */
export function nodesAt(tree: SyntaxTree, offset: number): readonly SyntaxNode[] {
  const holds = (node: SyntaxNode) => {
    const { start, end } = extentIn(tree, node);
    return start <= offset && offset < end;
  };
  const path: SyntaxNode[] = [];
  for (
    let node: SyntaxNode | undefined = holds(tree.root) ? tree.root : undefined;
    node !== undefined;
    node = childrenOf(tree, node).find(holds)
  ) {
    path.push(node);
  }
  return path;
}

/**
 * Each node's extent in each tree that holds it: a node reused across edits sits at other offsets.
 */
const extents = new SequenceMemo<TreePlaces | SyntaxNode, Span>(weakly);

/**
 * The text `node` and every node under it cover in `tree`'s text, through its body, members and
 * items, which its own span may leave out. Children come in source order, so the first and last
 * child decide it, level by level down to the leaves.
 */
export function extentIn(tree: TreePlaces, node: SyntaxNode): Span {
  return extents.get([tree, node], () => {
    let { start, end } = spanIn(tree, node.span);
    for (
      let [first] = childrenOf(tree, node);
      first !== undefined;
      [first] = childrenOf(tree, first)
    ) {
      start = Math.min(start, spanIn(tree, first.span).start);
    }
    for (let last = lastChildOf(tree, node); last !== undefined; last = lastChildOf(tree, last)) {
      end = Math.max(end, spanIn(tree, last.span).end);
    }
    return { start, end };
  });
}

function lastChildOf(tree: TreeBodies, node: SyntaxNode): SyntaxNode | undefined {
  return childrenOf(tree, node).at(-1);
}

/**
 * Whether `node` makes a function of its own: a lambda or a function declaration, a local function
 * wherever a body holds it (§6.4), and a walk's own root where it starts at a declared one.
 */
export function nestsFunction(node: SyntaxNode): node is Lambda | FunctionDeclaration {
  return node.kind === 'Lambda' || node.kind === 'FunctionDeclaration';
}

/**
 * The children of `node` that run where it stands, as part of the function holding it: none for a
 * lambda or local function, whose body runs when it is called. Walking a body by these alone never
 * enters code that runs later; a checked body's sugar runs as its core (checker `childrenRunning`).
 */
export function bodyChildrenOf(node: SyntaxNode): readonly SyntaxNode[] {
  return nestsFunction(node) ? [] : fieldChildrenOf(node);
}
