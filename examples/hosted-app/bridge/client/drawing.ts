/**
 * A drawing as a copy of a view reports it (appkit/drawing.ista): its nodes by path (`/0/2`), the
 * root at `''`. The bridge keeps a tab's drawing up to date and never reads a node beyond its tag:
 * which node types there are, and how each is drawn, is the platform's components'.
 *
 * - A patch replaces one node; `Hidden`, which a drawing never holds, takes the node's subtree with
 *   it.
 * - Integers are `bigint`s: a drawing comes from a runtime's report, never off the wire.
 */

/** A node, as far as the bridge reads one: its type. */
interface DrawnNode {
  readonly _type: string;
}

/** A node the drawing changed, at its path; `Hidden` when it is gone. */
export interface Patch {
  readonly path: string;
  readonly node: DrawnNode;
}

export type Drawing = Map<string, DrawnNode>;

export function applyPatch(drawing: Drawing, { path, node }: Patch): void {
  if (node._type !== 'Hidden') {
    drawing.set(path, node);
    return;
  }
  for (const key of drawing.keys()) {
    if (key === path || key.startsWith(`${path}/`)) {
      drawing.delete(key);
    }
  }
}
