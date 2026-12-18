/**
 * The kit's nodes as a drawing records them (appkit/kit/*.ista, each component's `at.put`, an input's
 * through `drawInput`): one union over `_type`, so whatever handles every node type is a table keyed
 * by it (variants.ts) and a node type left out fails to compile. A drawing is its nodes by path (`/0/2`); a patch
 * replaces one node, and `Hidden`, which a drawing never holds, takes the node's subtree with it.
 *
 * Integers are `bigint`s: a drawing comes from a runtime's report (json.ts), never off the wire.
 * The root is at `''`; a node's children are the paths one segment below it, in index order.
 */

import { jsonText } from './json.ts';
import { type ByType, byType } from './variants.ts';

/** The tone a badge or button is drawn in (appkit/kit/tone.ista). */
interface Tone {
  readonly _type: 'Neutral' | 'Info' | 'Success' | 'Warning' | 'Danger';
}

/** What every input draws: where its edits go, whether they sync (a duration), and its value. */
interface InputOf<K extends string, V> {
  readonly _type: K;
  /** Its state's key and the field's path within it, which an `Edit` names. */
  readonly key: string;
  readonly path: string;
  /** How long its edits settle before they sync, in milliseconds; none for a local state. */
  readonly syncMs: bigint | null;
  readonly label: string;
  readonly value: V;
  readonly errors: readonly string[];
}

export type InputNode =
  | (InputOf<'TextField', string> & { readonly lines: bigint })
  | InputOf<'DateField', string | null>
  | (InputOf<'NumberField', bigint> & { readonly min: bigint | null; readonly max: bigint | null })
  | InputOf<'Toggle', boolean>;

export type Node =
  | InputNode
  | {
      readonly _type: 'Button';
      readonly label: string;
      readonly tone: Tone;
      readonly checks: boolean;
    }
  | { readonly _type: 'Badge'; readonly label: string; readonly tone: Tone }
  | { readonly _type: 'Stat'; readonly label: string; readonly value: string }
  | { readonly _type: 'Heading'; readonly text: string }
  | { readonly _type: 'Text'; readonly markdown: string }
  | { readonly _type: 'Card'; readonly title: string }
  | { readonly _type: 'Section'; readonly title: string | null }
  | { readonly _type: 'Table'; readonly columns: readonly string[] }
  | { readonly _type: 'Row' | 'Column' | 'TableRow' | 'Fragment' };

/** A node the drawing changed, at its path; `Hidden` when it is gone. */
export interface Patch {
  readonly path: string;
  readonly node: Node | { readonly _type: 'Hidden' };
}

/** A drawing: its nodes by path. */
export type Drawing = Map<string, Node>;

/** Whether `node` is an input, whose edits go to its state. */
export const isInput = (node: Node): node is InputNode => 'key' in node;

/** `drawing` with `patch` applied. */
export function applyPatch(drawing: Drawing, patch: Patch): void {
  const { path, node } = patch;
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

/** Paths in drawing order: by each segment's index, a parent before its children. */
const inDrawingOrder = (a: string, b: string): number =>
  a.localeCompare(b, 'en', { numeric: true });

/** Each path of `drawing` with a node below it, and those nodes' paths, in drawing order. */
export function childPaths(drawing: Drawing): ReadonlyMap<string, readonly string[]> {
  const children = new Map<string, string[]>();
  for (const path of [...drawing.keys()].toSorted(inDrawingOrder)) {
    if (path !== '') {
      const parent = path.slice(0, path.lastIndexOf('/'));
      const siblings = children.get(parent) ?? [];
      siblings.push(path);
      children.set(parent, siblings);
    }
  }
  return children;
}

const inputLine = (node: InputNode) =>
  `${node.label}=${jsonText(node.value)}${node.errors.length > 0 ? ` (${node.errors.join(', ')})` : ''}`;
const titled = (node: { readonly title: string | null }) => (node.title ? `# ${node.title}` : '');
const nothing = () => '';

/** Each node type as a line of text; a group reads as its title, if it has one. */
const lines: ByType<Node, string> = {
  TextField: inputLine,
  DateField: inputLine,
  NumberField: inputLine,
  Toggle: inputLine,
  Button: (node) => `<${node.label}>`,
  Badge: (node) => `[${node.label}]`,
  Stat: (node) => `${node.label}: ${node.value}`,
  Heading: (node) => node.text,
  Text: (node) => node.markdown,
  Card: titled,
  Section: titled,
  Table: nothing,
  Row: nothing,
  Column: nothing,
  TableRow: nothing,
  Fragment: nothing,
};

/** `drawing` as one line of text, its nodes in path order. */
export const textOf = (drawing: Drawing): string =>
  [...drawing]
    .toSorted(([a], [b]) => inDrawingOrder(a, b))
    .map(([, node]) => byType(lines, node))
    .filter(Boolean)
    .join(' | ');
