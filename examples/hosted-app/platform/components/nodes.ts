/**
 * The component format (contract/components.ista `Node`) as the mock platform's components know it:
 * one union over `_type`, so whatever handles every node type is a table keyed by it (variants.ts)
 * and a node type left out fails to compile. The bridge carries a view's drawing without reading its
 * nodes; `nodesOf` reads them as this union.
 *
 * A drawing arrives in a document's canonical form (bridge/sync/document.ts), so its integers are
 * numbers. A node's children are the paths one segment below it, in index order.
 */

import { encodeJson } from 'istalang/json';
import { type ByType, byType } from './variants.ts';

/** The tone a badge or button is drawn in (contract/components.ista). */
interface Tone {
  readonly _type: 'Neutral' | 'Info' | 'Success' | 'Warning' | 'Danger';
}

/** What every input draws: its label, its value and its errors. An edit names its path. */
interface InputOf<K extends string, V> {
  readonly _type: K;
  readonly label: string;
  readonly value: V;
  readonly errors: readonly string[];
}

export type InputNode =
  | (InputOf<'TextField', string> & { readonly lines: number })
  | InputOf<'DateField', string>
  | (InputOf<'NumberField', number> & { readonly min: number | null; readonly max: number | null })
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
  /** A person by id, which the platform draws as its profile of them. */
  | { readonly _type: 'PersonName'; readonly id: string }
  | { readonly _type: 'Heading'; readonly text: string }
  | { readonly _type: 'Text'; readonly markdown: string }
  | { readonly _type: 'Card'; readonly title: string }
  | { readonly _type: 'Section'; readonly title: string | null }
  | { readonly _type: 'Table'; readonly columns: readonly string[] }
  | { readonly _type: 'Row' | 'Column' | 'TableRow' | 'Fragment' | 'Closed' };

/** A drawing, as the component format has it: its nodes by path. The bridge hands it on unread. */
export type Drawing = Readonly<Record<string, Node>>;

/** A drawing the bridge handed on, its nodes by path. */
export const nodesOf = (drawing: unknown): ReadonlyMap<string, Node> =>
  new Map(Object.entries((drawing ?? {}) as Drawing));

/** Paths in drawing order: by each segment's index, a parent before its children. */
const inDrawingOrder = (a: string, b: string): number =>
  a.localeCompare(b, 'en', { numeric: true });

/** Each path of `nodes` with a node below it, and those nodes' paths, in drawing order. */
export function childPaths(
  nodes: ReadonlyMap<string, Node>,
): ReadonlyMap<string, readonly string[]> {
  const children = new Map<string, string[]>();
  for (const path of [...nodes.keys()].toSorted(inDrawingOrder)) {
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
  `${node.label}=${encodeJson(node.value)}${node.errors.length > 0 ? ` (${node.errors.join(', ')})` : ''}`;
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
  PersonName: (node) => node.id,
  Heading: (node) => node.text,
  Text: (node) => node.markdown,
  Card: titled,
  Section: titled,
  Table: nothing,
  Row: nothing,
  Column: nothing,
  TableRow: nothing,
  Fragment: nothing,
  Closed: () => '(closed)',
};

/** `drawing` as one line of text, its nodes in path order. */
export const textOf = (drawing: unknown): string =>
  [...nodesOf(drawing)]
    .toSorted(([a], [b]) => inDrawingOrder(a, b))
    .map(([, node]) => byType(lines, node))
    .filter(Boolean)
    .join(' | ');
