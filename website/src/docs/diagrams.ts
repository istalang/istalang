/**
 * Draws the docs' diagrams: a `mermaid` fence becomes an SVG as the site is built, in the site's own
 * colours, so a reader loads no script and the Markdown twin keeps the diagram as text.
 *
 * Rejected: Mermaid itself, which draws only in a browser, the reader's or one the build would need.
 */

import { renderMermaidSVG } from 'beautiful-mermaid';

/** The piece of a Markdown tree read here: a node, its fence's language and text, what it holds. */
interface MarkdownNode {
  type: string;
  lang?: string | null;
  value?: string;
  children?: MarkdownNode[];
}

/** The font the drawing asks another site for, which ours loads itself. */
const fontImport = /@import url\([^)]*\);/gu;

/** A Markdown plugin replacing each `mermaid` fence by its drawing. */
export function drawnDiagrams(): (tree: MarkdownNode) => void {
  return drawIn;
}

function drawIn(node: MarkdownNode): void {
  node.children = node.children?.map((child) => {
    drawIn(child);
    return child.type === 'code' && child.lang === 'mermaid'
      ? { type: 'html', value: drawingOf(child.value ?? '') }
      : child;
  });
}

function drawingOf(diagram: string): string {
  const svg = renderMermaidSVG(diagram, {
    bg: 'var(--sl-color-bg)',
    fg: 'var(--sl-color-text)',
    accent: 'var(--sl-color-text-accent)',
    font: 'inherit',
    transparent: true,
  });
  // Blank lines would end the HTML block it stands in.
  const drawn = svg.replaceAll(fontImport, '').replaceAll(/\n\s*\n/gu, '\n');
  return `<figure class="diagram">${drawn}</figure>`;
}
