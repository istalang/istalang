// The kit's node types, as each component draws itself (appkit/kit), and the text a drawing reads as.
import { j } from './world.mjs';

export const inputs = new Set(['TextField', 'DateField', 'NumberField', 'Toggle']);
const groups = new Set(['Card', 'Section', 'Row', 'Column', 'Table', 'TableRow', 'Fragment']);

/** A drawing's nodes by path, a patch applied: a hidden node takes its whole subtree with it. */
export function applyPatch(nodes, patch) {
  if (patch.node._type !== 'Hidden') {
    nodes.set(patch.path, patch.node);
    return;
  }
  for (const key of nodes.keys()) {
    if (key === patch.path || key.startsWith(`${patch.path}/`)) {
      nodes.delete(key);
    }
  }
}

const inputLine = (n) =>
  `${n.label}=${j(n.value)}${n.errors.length > 0 ? ` (${n.errors.join(', ')})` : ''}`;

const lineOf = (n) => {
  if (groups.has(n._type)) {
    return n.title ? `# ${n.title}` : '';
  }
  if (inputs.has(n._type)) {
    return inputLine(n);
  }
  switch (n._type) {
    case 'Stat':
      return `${n.label}: ${n.value}`;
    case 'Text':
    case 'Heading':
      return n.text ?? n.markdown;
    case 'Badge':
      return `[${n.label}]`;
    case 'Button':
      return `<${n.label}>`;
    default:
      return '';
  }
};

/** A drawing (nodes by path) as one line of text, in path order. */
export const textOf = (nodes) =>
  [...nodes]
    .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
    .map(([, n]) => lineOf(n))
    .filter(Boolean)
    .join(' | ');
